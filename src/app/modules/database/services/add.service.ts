import { Injectable } from '@angular/core';
import { CardSPEC } from '../../core/models/spec.model';
import { db } from './db';

@Injectable({
  providedIn: 'root',
})
export class AddService {
  /**
   * Add directory
   */
  public async dir(
    id: string,
    owner: string,
    icon: string,
    title: string,
    fields: string[],
    /** the birth of the directory, unix ms; not given: the directory has none */
    born?: number,
  ) {
    return await db.directory.add({
      id,
      owner,
      icon,
      title,
      fields,
      ...(born === undefined ? {} : { born }),
    });
  }

  /**
   * Add card
   */
  public async card(
    id: string,
    owner: string,
    contents: string[],
    next: number,
    prev: number,
    spec: CardSPEC,
  ) {
    return await db.card.add({
      id,
      owner,
      contents,
      next,
      prev,
      spec,
    });
  }
}
