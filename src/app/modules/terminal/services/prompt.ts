import { Directory } from '../../database/services/db';

/**
 * The path in the prompt: every directory is a part with its icon and its title.
 * Pure, so it is tested by plain specs. The view draws the parts as chips:
 *
 *   ╭─axl@memos / (🌎 Languages) / (🇩🇪 German)
 *   ╰─$
 */
export interface PathPart {
  /** the emoji of the directory, empty when it has none (then only the title is shown) */
  icon: string;
  title: string;
  /** the text of the chip, `🇩🇪 German`: what is copied when it is selected */
  label: string;
}

/** the parts of a path, from the root down to the current directory; the root has none */
export function pathParts(path: Pick<Directory, 'icon' | 'title'>[]): PathPart[] {
  return path.map((dir) => ({
    icon: dir.icon ?? '',
    title: dir.title,
    label: dir.icon ? `${dir.icon} ${dir.title}` : dir.title,
  }));
}

/** the same path as plain text, for a place with no chips: `/🌎 Languages/🇩🇪 German` */
export function pathText(parts: PathPart[]): string {
  return '/' + parts.map((part) => part.label).join('/');
}
