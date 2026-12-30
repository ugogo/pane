/** For a button that stays pressed: `aria-pressed` tells it, `data-pressed` gives it Pickle's look. */
export function pressed(isPressed: boolean) {
  return {
    'aria-pressed': isPressed,
    'data-pressed': isPressed ? '' : undefined,
  };
}
