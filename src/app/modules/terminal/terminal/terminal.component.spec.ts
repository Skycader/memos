import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';

import { Directory } from '../../database/services/db';
import { ShellService } from '../services/shell.service';
import { TerminalComponent } from './terminal.component';

describe('TerminalComponent', () => {
  let component: TerminalComponent;
  let fixture: ComponentFixture<TerminalComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FormsModule],
      declarations: [TerminalComponent]
    });
    fixture = TestBed.createComponent(TerminalComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('the gray hint of a card', () => {
    const view = (extra: { hint?: string } = {}) => ({
      shown: [{ name: 'Translation', value: 'Я здоров' }],
      want: 'Original',
      answer: 'Ich bin gesund',
      dir: 'German',
      rank: '',
      need: '100%',
      age: '00:00:00',
      late: true,
      commands: ['/help'],
      ...extra,
    });

    afterEach(() => (TestBed.inject(ShellService).card = null));

    it('the empty input shows the name of the field to type', () => {
      TestBed.inject(ShellService).card = view();
      component.input = '';
      expect(component.hint).toEqual({ rest: 'Original', kind: 'abort' });
    });

    it('after /forgot the empty input shows the whole right answer, not the field name', () => {
      TestBed.inject(ShellService).card = view({ hint: 'Ich bin gesund' });
      component.input = '';
      expect(component.hint).toEqual({ rest: 'Ich bin gesund', kind: 'abort' });
    });

    it('a typed text has no hint, with or without the answer hint', () => {
      TestBed.inject(ShellService).card = view({ hint: 'Ich bin gesund' });
      component.input = 'Ich';
      expect(component.hint).toBeNull();
    });
  });

  describe('signed chips', () => {
    it('the sign of +03:13:44 gets its own span, the copied text stays whole', () => {
      component.lines = [
        {
          kind: 'chips',
          text: 'success +03:13:44',
          chips: [
            { text: 'success', kind: 'ok', icon: 'check' },
            { text: '+03:13:44', kind: 'ok' },
          ],
        },
      ];
      fixture.detectChanges();
      const texts = fixture.nativeElement.querySelectorAll('.chips-row .chip-text') as NodeListOf<HTMLElement>;
      expect(texts[0].querySelector('.chip-sign')).toBeNull();
      expect(texts[0].textContent).toBe('success');
      expect(texts[1].querySelector('.chip-sign')?.textContent).toBe('+');
      expect(texts[1].textContent).toBe('+03:13:44');
      expect(component.chipSign('-30:00:00')).toBe('-');
      expect(component.chipRest('-30:00:00')).toBe('30:00:00');
      expect(component.chipSign('a-b')).toBe('');
      expect(component.chipRest('a-b')).toBe('a-b');
    });
  });

  describe('the path in the prompt', () => {
    const dir = (id: string, icon: string, title: string): Directory => ({ id, owner: '/', icon, title, fields: [] });
    const chips = () =>
      Array.from(fixture.nativeElement.querySelectorAll('.prompt .chip-dir') as NodeListOf<HTMLElement>).map((chip) =>
        chip.textContent?.trim()
      );
    const topText = () =>
      ((fixture.nativeElement.querySelector('.prompt .prompt-top') as HTMLElement).textContent as string)
        .replace(/\s+/g, ' ')
        .trim();

    afterEach(() => TestBed.inject(ShellService).terminal.setPath([]));

    it('the root has no chips: only the corner, who and /', () => {
      expect(chips()).toEqual([]);
      expect(topText()).toBe('╭─axl@memos /');
    });

    it('every directory is a chip with its icon, between slashes', () => {
      TestBed.inject(ShellService).terminal.setPath([dir('a1', '🌎', 'Languages'), dir('b2', '🇩🇪', 'German')]);
      fixture.detectChanges();
      expect(chips()).toEqual(['🌎 Languages', '🇩🇪 German']);
      expect(topText()).toBe('╭─axl@memos / 🌎 Languages / 🇩🇪 German');
    });

    it('a directory without an icon is a chip with its title only', () => {
      TestBed.inject(ShellService).terminal.setPath([dir('a1', '', 'Plain')]);
      fixture.detectChanges();
      expect(chips()).toEqual(['Plain']);
    });

    it('a command that was run keeps the path it was run in, and the chips are text that can be selected', async () => {
      const shell = TestBed.inject(ShellService);
      shell.terminal.setPath([dir('a1', '🌎', 'Languages')]);
      component.input = 'help';
      await component.submit();
      shell.terminal.setPath([]);
      fixture.detectChanges();
      const old = fixture.nativeElement.querySelector('.cmd .chip-dir') as HTMLElement;
      expect(old.textContent?.trim()).toBe('🌎 Languages');
      expect(getComputedStyle(old).userSelect).toBe('text');
      expect((fixture.nativeElement.querySelector('.cmd') as HTMLElement).textContent).toContain('╰─$ help');
      expect(chips()).toEqual([]);
    });
  });
});
