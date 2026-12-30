export interface Gradient {
  id: string;
  label: string;
  stops: string[];
}

/** All of them run from the top left to the bottom right. */
export const GRADIENT_ANGLE = 135;

/** The backgrounds to choose from. The first one is the default. */
export const gradients: Gradient[] = [
  { id: 'sunset', label: 'Sunset', stops: ['#ff7e5f', '#feb47b'] },
  { id: 'ocean', label: 'Ocean', stops: ['#2193b0', '#6dd5ed'] },
  { id: 'grape', label: 'Grape', stops: ['#667eea', '#764ba2'] },
  { id: 'peach', label: 'Peach', stops: ['#ffecd2', '#fcb69f'] },
  { id: 'mint', label: 'Mint', stops: ['#1d976c', '#93f9b9'] },
  { id: 'midnight', label: 'Midnight', stops: ['#141e30', '#243b55'] },
  { id: 'bloom', label: 'Bloom', stops: ['#f093fb', '#f5576c'] },
  { id: 'sky', label: 'Sky', stops: ['#4facfe', '#00f2fe'] },
  { id: 'mango', label: 'Mango', stops: ['#ffe259', '#ffa751'] },
  {
    id: 'graphite',
    label: 'Graphite',
    stops: ['#0f2027', '#203a43', '#2c5364'],
  },
];

export function gradientCss({ stops }: Gradient) {
  return `linear-gradient(${GRADIENT_ANGLE}deg, ${stops.join(', ')})`;
}
