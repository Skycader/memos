import { Injectable } from '@angular/core';
import { CoreService } from '../../core/services/core.service';
import { Directory as Dir } from '../../database/services/db';

@Injectable({
  providedIn: 'root',
})
export class TerminalService {
  /**
   * Terminal session: where the user currently is
   * Callable from the shell and from anything else, such as a GUI
   *
   * The path is a list of directories from the root down to the current one.
   * Nothing is cached: directories are looked up in the database when needed,
   * so the session never sees stale data
   */
  private path: Dir[] = [];

  constructor(private core: CoreService) {}

  public getPath(): Dir[] {
    return [...this.path];
  }

  public setPath(path: Dir[]) {
    this.path = [...path];
  }

  /**
   * Current Directory ID, '/' for the root
   */
  public getCDI(): string {
    return this.path.at(-1)?.id ?? '/';
  }

  public pwd(): string {
    return '/' + this.path.map((dir) => dir.title).join('/');
  }

  /**
   * Find where a path leads without going there
   * @param from directory to start from
   * @param target `French`, `..`, `/`, `French/Verbs`, `/French`, `../Spanish`; any name
   * in it can be the id of a directory instead (`4a3x`, `French/4a3x`). A relative path whose FIRST name is not
   * in the directory you are in is looked up in the whole tree: when exactly one directory has that title (or
   * that id) the path starts there (`cd German` from the root goes to /Languages/German); two with the same title
   * is an error that lists them. An absolute path (`/German`) and the names after the first are never searched for
   * @throws Error if some part of the path does not exist, or the first name fits several directories
   */
  public async resolve(from: Dir[], target: string): Promise<Dir[]> {
    const path = target.startsWith('/') ? [] : [...from];
    let first = !target.startsWith('/');

    for (const segment of target.split('/')) {
      if (segment === '' || segment === '.') continue;
      if (segment === '..') {
        path.pop();
        continue;
      }
      const owner = path.at(-1)?.id ?? '/';
      const dirs = await this.core.lsdir(owner, 0);
      /** a directory is named by its title, or by its id as ls shows it; a title wins */
      const dir = dirs.find((item) => item.title === segment) ?? dirs.find((item) => item.id === segment);
      if (dir) path.push(dir);
      else if (first) path.splice(0, path.length, ...(await this.findAnywhere(segment)));
      else throw new Error(`Directory does not exist: ${segment}`);
      first = false;
    }
    return path;
  }

  /**
   * The path from the root to the only directory in the whole tree with this title (or, failing a title, this id)
   * @throws Error if there is none, or there are several (the message gives their paths)
   */
  private async findAnywhere(name: string): Promise<Dir[]> {
    const all = await this.core.allDirs();
    let found = all.filter((dir) => dir.title === name);
    if (found.length === 0) found = all.filter((dir) => dir.id === name);
    if (found.length === 0) throw new Error(`Directory does not exist: ${name}`);

    const byId = new Map(all.map((dir) => [dir.id, dir]));
    const pathTo = (dir: Dir): Dir[] => {
      const way: Dir[] = [];
      for (let at: Dir | undefined = dir; at !== undefined && !way.includes(at); at = byId.get(at.owner)) way.unshift(at);
      return way;
    };
    if (found.length > 1) {
      const where = found.map((dir) => '/' + pathTo(dir).map((part) => part.title).join('/')).sort();
      throw new Error(`Several directories are named "${name}": ${where.join(', ')} (give the path or the id)`);
    }
    return pathTo(found[0]);
  }

  /**
   * Go to a directory, the path stays as it was if the target does not exist
   */
  public async cd(target: string) {
    this.path = await this.resolve(this.path, target);
  }

  /**
   * Step back out of directories that do not exist anymore,
   * for example after rmdir of the directory we are in
   */
  public async revalidate() {
    const kept: Dir[] = [];
    for (const dir of this.path) {
      const siblings = await this.core.lsdir(kept.at(-1)?.id ?? '/', 0);
      const found = siblings.find((item) => item.id === dir.id);
      if (!found) break;
      kept.push(found);
    }
    this.path = kept;
  }
}
