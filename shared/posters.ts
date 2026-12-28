/**
 * Joke posters by the fictional Ministry of Furniture. Drawn on a canvas by
 * the renderer and reused by the interface. No real-world symbols or people.
 */
import type { InkName } from './palette.ts';

export type PosterMotif =
  | 'chair' | 'eye' | 'lamp' | 'megaphone' | 'turnip' | 'fist_spoon' | 'teapot' | 'rays_crate' | 'sofa' | 'plant';

export interface PosterArt {
  headline: string;
  footer: string;
  motif: PosterMotif;
  paper: InkName;
  main: InkName;
  accent: InkName;
}

export const POSTERS: readonly PosterArt[] = [
  { headline: 'TRUST NO CHAIR', footer: 'Ministry of Furniture', motif: 'chair', paper: 'cream', main: 'red', accent: 'charcoal' },
  { headline: 'THE LAMP IS LISTENING', footer: 'Speak dimly', motif: 'lamp', paper: 'mustard', main: 'navy', accent: 'red' },
  { headline: 'IS IT A CRATE?', footer: 'Shoot first. Apologise to the crate.', motif: 'rays_crate', paper: 'cream', main: 'orange', accent: 'navy' },
  { headline: 'SIT DOWN. BE COUNTED.', footer: 'Annual sofa census', motif: 'sofa', paper: 'sky', main: 'darkRed', accent: 'cream' },
  { headline: 'EYES ON THE OTTOMAN', footer: 'Vigilance is comfortable', motif: 'eye', paper: 'red', main: 'cream', accent: 'charcoal' },
  { headline: 'LOOSE LIDS SINK KETTLES', footer: 'Tea Security Bureau', motif: 'teapot', paper: 'cream', main: 'teal', accent: 'red' },
  { headline: 'MORE TURNIPS!', footer: 'Fewer questions', motif: 'turnip', paper: 'mustard', main: 'darkRed', accent: 'green' },
  { headline: 'REPORT SHY SHRUBS', footer: 'A good plant has nothing to hide', motif: 'plant', paper: 'cream', main: 'green', accent: 'orange' },
  { headline: 'LOUDER IS TRUER', footer: 'Office of Announcements', motif: 'megaphone', paper: 'orange', main: 'cream', accent: 'navy' },
  { headline: 'STIR TOGETHER', footer: 'One spoon, one soup', motif: 'fist_spoon', paper: 'cream', main: 'red', accent: 'mustard' },
];
