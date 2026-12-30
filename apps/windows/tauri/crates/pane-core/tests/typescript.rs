//! Writes `apps/windows/src/lib/commands.ts` from the Rust source: a function
//! for each registered command and every type they use. The test fails when the
//! file is out of date; `pnpm run commands:gen` updates it.
//!
//! It reads the source instead of the compiled app, so it runs without Windows.
//! It panics on anything it doesn't know rather than writing a wrong type.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fmt::Write;
use std::path::{Path, PathBuf};
use std::{env, fs};

use syn::punctuated::Punctuated;
use syn::{
    Attribute, Expr, Fields, FnArg, GenericArgument, Item, ItemEnum, ItemFn, ItemStruct, Lit, Meta,
    Pat, PathArguments, ReturnType, Token, Type,
};

const TARGET: &str = "../../../src/lib/commands.ts";

const HEADER: &str = "\
// Generated from the Rust source by `pnpm run commands:gen`. Do not edit.

import { invoke } from '@/lib/invoke';
";

/// Types the UI needs that no command mentions: errors and event payloads.
const MORE_TYPES: [&str; 2] = ["ErrorCode", "VolumeChange"];

/// Arguments that Tauri fills in itself.
const FROM_TAURI: [&str; 3] = ["AppHandle", "State", "WebviewWindow"];

/// The argument of a command that receives plain bytes, which has no other one.
const BYTES: &str = "Request";

const LINE_WIDTH: usize = 80;

#[test]
fn typescript_commands_are_up_to_date() {
    let expected = generate();
    let path = root().join(TARGET);

    if env::var_os("UPDATE_COMMANDS").is_some() {
        fs::write(path, expected).unwrap();
        return;
    }

    let actual = fs::read_to_string(path).unwrap().replace("\r\n", "\n");

    assert!(
        actual == expected,
        "src/lib/commands.ts is out of date: run `pnpm run commands:gen`"
    );
}

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn generate() -> String {
    let source = Source::read();
    let mut types = Types::new(&source);
    let mut functions = String::new();

    for command in source.registered() {
        functions += &function(&mut types, command);
    }

    for name in MORE_TYPES {
        types.need(name);
    }

    format!("{HEADER}\n{}{}\n", types.write(), functions.trim_end())
}

#[derive(Default)]
struct Source {
    lib: String,
    /// The functions of `commands/`, by module, then name.
    commands: HashMap<(String, String), ItemFn>,
    types: HashMap<String, Vec<Item>>,
}

impl Source {
    fn read() -> Self {
        let app = root().join("../../src");

        let mut source = Self {
            lib: fs::read_to_string(app.join("lib.rs")).unwrap(),
            ..Self::default()
        };

        source.read_folder(&app);
        source.read_folder(&root().join("src"));
        source
    }

    fn read_folder(&mut self, folder: &Path) {
        let has_commands = folder.ends_with("commands");

        for entry in fs::read_dir(folder).unwrap() {
            let path = entry.unwrap().path();

            if path.is_dir() {
                self.read_folder(&path);
            } else if path.extension().is_some_and(|e| e == "rs") {
                let module = path.file_stem().unwrap().to_str().unwrap().to_string();
                let file = syn::parse_file(&fs::read_to_string(&path).unwrap()).unwrap();

                if has_commands {
                    self.add_commands(&module, &file.items);
                }

                self.add_types(file.items);
            }
        }
    }

    fn add_commands(&mut self, module: &str, items: &[Item]) {
        for item in items {
            if let Item::Fn(function) = item {
                let name = function.sig.ident.to_string();
                self.commands
                    .insert((module.into(), name), function.clone());
            }
        }
    }

    fn add_types(&mut self, items: Vec<Item>) {
        for item in items {
            match item {
                Item::Mod(inner) if inner.ident != "tests" => {
                    self.add_types(inner.content.map(|(_, items)| items).unwrap_or_default());
                }
                Item::Struct(ItemStruct { ref ident, .. })
                | Item::Enum(ItemEnum { ref ident, .. }) => {
                    self.types.entry(ident.to_string()).or_default().push(item);
                }
                _ => {}
            }
        }
    }

    /// The commands in `generate_handler!`, in that order.
    fn registered(&self) -> Vec<&ItemFn> {
        let commands: Vec<_> = self
            .lib
            .lines()
            .filter_map(|line| line.trim().strip_prefix("commands::")?.strip_suffix(','))
            .map(|path| {
                let (module, name) = path.split_once("::").unwrap();
                let key = (module.to_string(), name.to_string());
                self.commands.get(&key).expect(path)
            })
            .collect();

        assert!(!commands.is_empty(), "found no command in lib.rs");
        commands
    }
}

/// The types found so far. Naming one here also finds the types inside it.
struct Types<'a> {
    source: &'a Source,
    written: BTreeMap<String, String>,
    started: BTreeSet<String>,
}

impl<'a> Types<'a> {
    fn new(source: &'a Source) -> Self {
        Self {
            source,
            written: BTreeMap::new(),
            started: BTreeSet::new(),
        }
    }

    fn write(&self) -> String {
        self.written
            .values()
            .map(|text| format!("{text}\n"))
            .collect()
    }

    fn need(&mut self, name: &str) {
        if !self.started.insert(name.into()) {
            return;
        }

        let found = self.source.types.get(name).map_or(&[][..], Vec::as_slice);

        let text = match found {
            [Item::Struct(item)] => self.structure(item),
            [Item::Enum(item)] => enumeration(item),
            [] => panic!("no struct or enum is called {name}"),
            _ => panic!("two types are called {name}: the UI needs unique names"),
        };

        self.written.insert(name.into(), text);
    }

    fn structure(&mut self, item: &ItemStruct) -> String {
        let name = &item.ident;
        let docs = docs(&item.attrs, "");
        let serde = Serde::read(&item.attrs);

        let fields = match &item.fields {
            Fields::Named(fields) => &fields.named,
            Fields::Unnamed(fields) if serde.has("transparent") => {
                let inner = self.typescript(&fields.unnamed[0].ty);
                return format!("{docs}export type {name} = {inner};\n");
            }
            _ => panic!("{name} has no named fields"),
        };

        let mut parents = String::new();
        let mut body = String::new();

        for field in fields {
            let ty = self.typescript(&field.ty);

            if Serde::read(&field.attrs).has("flatten") {
                let word = if parents.is_empty() { " extends" } else { "," };
                write!(parents, "{word} {ty}").unwrap();
                continue;
            }

            let docs = self::docs(&field.attrs, "  ");
            let field = serde.rename(&field.ident.as_ref().unwrap().to_string());
            writeln!(body, "{docs}  {field}: {ty};").unwrap();
        }

        format!("{docs}export interface {name}{parents} {{\n{body}}}\n")
    }

    fn typescript(&mut self, ty: &Type) -> String {
        match ty {
            Type::Tuple(tuple) if tuple.elems.is_empty() => "void".into(),
            Type::Tuple(tuple) => {
                let items: Vec<_> = tuple.elems.iter().map(|ty| self.typescript(ty)).collect();
                format!("[{}]", items.join(", "))
            }
            Type::Path(path) => {
                let last = path.path.segments.last().unwrap();
                let name = last.ident.to_string();

                let inner = match &last.arguments {
                    PathArguments::AngleBracketed(args) => match args.args.first() {
                        Some(GenericArgument::Type(ty)) => self.typescript(ty),
                        _ => panic!("cannot read the arguments of {name}"),
                    },
                    _ => String::new(),
                };

                match name.as_str() {
                    "Result" => inner,
                    "Option" => format!("{inner} | null"),
                    "Vec" if inner.contains(' ') && !inner.starts_with('[') => {
                        format!("({inner})[]")
                    }
                    "Vec" => format!("{inner}[]"),
                    "String" => "string".into(),
                    "bool" => "boolean".into(),
                    "u8" | "u16" | "u32" | "u64" | "usize" | "i32" | "f32" | "f64" => {
                        "number".into()
                    }
                    _ if inner.is_empty() => {
                        self.need(&name);
                        name
                    }
                    _ => panic!("no TypeScript for {name}<…>"),
                }
            }
            _ => panic!("no TypeScript for this kind of Rust type"),
        }
    }
}

fn enumeration(item: &ItemEnum) -> String {
    let serde = Serde::read(&item.attrs);

    let values: Vec<_> = item
        .variants
        .iter()
        .map(|variant| {
            let name = &variant.ident;
            assert!(variant.fields.is_empty(), "{name} holds a value");
            format!("'{}'", serde.rename(&name.to_string()))
        })
        .collect();

    let docs = docs(&item.attrs, "");
    let start = format!("{docs}export type {} =", item.ident);
    let one_line = values.join(" | ");

    let first_line = start.lines().last().unwrap().len();

    if first_line + one_line.len() + 2 <= LINE_WIDTH {
        format!("{start} {one_line};\n")
    } else if one_line.len() + 3 <= LINE_WIDTH {
        format!("{start}\n  {one_line};\n")
    } else {
        format!("{start}\n  | {};\n", values.join("\n  | "))
    }
}

fn function(types: &mut Types, command: &ItemFn) -> String {
    let command_name = command.sig.ident.to_string();
    let mut names = Vec::new();
    let mut parameters = Vec::new();
    let mut has_bytes = false;

    for input in &command.sig.inputs {
        let FnArg::Typed(input) = input else {
            panic!("{command_name} is a method");
        };

        let Pat::Ident(name) = &*input.pat else {
            panic!("{command_name} has an argument without a name");
        };

        if from_tauri(&input.ty) {
            continue;
        }

        if is_named(&input.ty, BYTES) {
            has_bytes = true;
            parameters.push("bytes: Uint8Array".into());
            continue;
        }

        let name = camel_case(&name.ident.to_string());
        parameters.push(format!("{name}: {}", types.typescript(&input.ty)));
        names.push(name);
    }

    let returned = match &command.sig.output {
        ReturnType::Default => "void".into(),
        ReturnType::Type(_, ty) => types.typescript(ty),
    };

    let docs = docs(&command.attrs, "");
    let start = format!("export function {}(", camel_case(&command_name));
    let mut signature = format!("{start}{}) {{", parameters.join(", "));

    if signature.len() > LINE_WIDTH {
        signature = format!("{start}\n  {},\n) {{", parameters.join(",\n  "));
    }

    let start = format!("  return invoke<{returned}>('{command_name}'");

    assert!(
        !has_bytes || names.is_empty(),
        "{command_name}: bytes are the only argument"
    );

    let mut call = match names.len() {
        0 if has_bytes => format!("{start}, bytes);"),
        0 => format!("{start});"),
        _ => format!("{start}, {{ {} }});", names.join(", ")),
    };

    if call.len() > LINE_WIDTH {
        call = format!("{start}, {{\n    {},\n  }});", names.join(",\n    "));
    }

    format!("{docs}{signature}\n{call}\n}}\n\n")
}

fn from_tauri(ty: &Type) -> bool {
    FROM_TAURI.iter().any(|name| is_named(ty, name))
}

fn is_named(ty: &Type, name: &str) -> bool {
    matches!(ty, Type::Path(path) if path.path.segments.last().unwrap().ident == name)
}

/// The first paragraph of a doc comment: the rest is for Rust readers.
fn docs(attrs: &[Attribute], indent: &str) -> String {
    let lines: Vec<_> = attrs
        .iter()
        .filter_map(|attr| match &attr.meta {
            Meta::NameValue(meta) if meta.path.is_ident("doc") => match &meta.value {
                Expr::Lit(value) => match &value.lit {
                    Lit::Str(text) => Some(text.value().trim().to_string()),
                    _ => None,
                },
                _ => None,
            },
            _ => None,
        })
        .take_while(|line| !line.is_empty())
        .collect();

    match &lines[..] {
        [] => String::new(),
        [line] => format!("{indent}/** {line} */\n"),
        _ => {
            let separator = format!("\n{indent} * ");
            let text = lines.join(&separator);
            format!("{indent}/**\n{indent} * {text}\n{indent} */\n")
        }
    }
}

/// What the `#[serde(…)]` attributes say.
struct Serde(Vec<Meta>);

impl Serde {
    fn read(attrs: &[Attribute]) -> Self {
        let options: Vec<_> = attrs
            .iter()
            .filter(|attr| attr.path().is_ident("serde"))
            .flat_map(|attr| {
                attr.parse_args_with(Punctuated::<Meta, Token![,]>::parse_terminated)
                    .unwrap()
            })
            .collect();

        for option in &options {
            let known = ["default", "flatten", "rename_all", "transparent"]
                .iter()
                .any(|name| option.path().is_ident(name));

            assert!(known, "this test does not know a serde option in use");
        }

        Self(options)
    }

    fn has(&self, name: &str) -> bool {
        self.0.iter().any(|option| option.path().is_ident(name))
    }

    fn rename(&self, name: &str) -> String {
        let style = self.0.iter().find_map(|option| match option {
            Meta::NameValue(meta) if meta.path.is_ident("rename_all") => match &meta.value {
                Expr::Lit(value) => match &value.lit {
                    Lit::Str(style) => Some(style.value()),
                    _ => None,
                },
                _ => None,
            },
            _ => None,
        });

        match style.as_deref() {
            None => name.into(),
            Some("camelCase") => camel_case(name),
            Some("kebab-case") => kebab_case(name),
            Some(style) => panic!("this test does not know the {style} style"),
        }
    }
}

/// From `snake_case` or `PascalCase`.
fn camel_case(name: &str) -> String {
    let mut result = String::new();
    let mut upper = false;

    for letter in name.chars() {
        match letter {
            '_' => upper = true,
            _ if result.is_empty() => result.push(letter.to_ascii_lowercase()),
            _ if upper => {
                result.push(letter.to_ascii_uppercase());
                upper = false;
            }
            _ => result.push(letter),
        }
    }

    result
}

/// From `PascalCase`.
fn kebab_case(name: &str) -> String {
    let mut result = String::new();

    for letter in name.chars() {
        if letter.is_ascii_uppercase() && !result.is_empty() {
            result.push('-');
        }

        result.push(letter.to_ascii_lowercase());
    }

    result
}
