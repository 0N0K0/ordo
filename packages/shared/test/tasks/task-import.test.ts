import { describe, expect, it } from 'vitest';
import { importedTaskInherits, parseCsv, parseCsvRows, readTaskImport, taskReferenceLink, withTaskReferences } from '../../src';

/** Headers of a table of tasks, in an order of their own, with columns that are not read. */
const HEADERS = ['Type', 'ID', 'Parente', 'Phase', 'Domaine', 'Tâche', 'Priorité', 'Points', 'Durée avec Claude (h)', 'Dépend de', 'Bloque', 'Relative à', 'Description'];

/**
 * A table of tasks as a spreadsheet saves it: a BOM, « ; », every cell between quotes, CRLF line ends.
 * @param {string[][]} rows Rows (cells in the order of `HEADERS`).
 * @returns {string} CSV text.
 */
function csv(rows: string[][]): string {
  return `\uFEFF${[HEADERS, ...rows].map((cells) => cells.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';')).join('\r\n')}\r\n`;
}

/**
 * A row of the table.
 * @param {Partial<Record<string, string>>} cells Cells by header.
 * @returns {string[]} Cells in the order of `HEADERS`.
 */
const row = (cells: Partial<Record<string, string>>): string[] => HEADERS.map((header) => cells[header] ?? '');

/** A parent, two sub-tasks and a task, linked together. */
const TABLE = csv([
  row({ Type: 'Parente', ID: '1.001', Phase: '1. Bases : socle', Domaine: 'Socle', Tâche: 'Préparer le socle', Priorité: 'Haute', 'Relative à': '1.002', Description: 'Voir 1.002 et 1.001.1 ; pas 3.14 ni 12.0005.' }),
  row({ Type: 'Sous-tâche', ID: '1.001.1', Parente: '1.001', Phase: '1. Bases : socle', Domaine: 'Socle', Tâche: 'Créer le modèle', Priorité: 'Haute', Points: '0,5', Bloque: '1.001.2' }),
  row({ Type: 'Sous-tâche', ID: '1.001.2', Parente: '1.001', Phase: '2. Suite', Domaine: 'Socle', Tâche: 'Brancher le modèle', Priorité: 'haute', Points: '3', 'Dépend de': '1.001.1', 'Relative à': '1.002' }),
  row({ Type: 'Tâche', ID: '1.002', Phase: '2. suite', Domaine: 'Écrans', Tâche: 'Écran « liste » ; filtres', Priorité: 'Basse', 'Dépend de': '1.001, 1.001.2', 'Relative à': '1.001, 1.001.2', Description: '### Critères\n\n- [ ] « a » ; b\n- [ ] dépend de 1.001.1' }),
]);

describe('reading of a table of tasks (CSV)', () => {
  it('reads cells between quotes holding « ; », line breaks and doubled quotes, without the BOM', () => {
    expect(parseCsv('\uFEFFa;"b;\r\nc ""d""";e\r\n\r\nf;g;h', ';')).toEqual([
      ['a', 'b;\r\nc "d"', 'e'],
      ['f', 'g', 'h'],
    ]);
  });

  it('keeps the line of each row in a spreadsheet, empty lines counted, a row with line breaks being one line', () => {
    expect(parseCsvRows('a;b\n\n"c\nd";e\n;\nf;g', ';')).toEqual([
      { line: 1, cells: ['a', 'b'] },
      { line: 3, cells: ['c\nd', 'e'] },
      { line: 5, cells: ['f', 'g'] },
    ]);
    const table = readTaskImport(`ID;Parente;Phase;Domaine;Tâche;Priorité;Points;Dépend de;Relative à;Description\n\n1.001;;;;;;;;;\n`);
    expect(table.errors).toEqual([{ line: 3, key: '1.001', message: 'Tâche : Le libellé est requis.' }]);
  });

  it('refuses a file that is not UTF-8 (replacement characters), at once', () => {
    expect(readTaskImport('ID;T\uFFFDche').errors).toEqual([{ line: null, key: null, message: 'Fichier non UTF-8 : enregistrez-le en « CSV UTF-8 ».' }]);
  });

  it('finds the columns by their header and reads each row in the order of the table', () => {
    const table = readTaskImport(TABLE);
    expect(table.errors).toEqual([]);
    expect(table.tasks.map((task) => [task.line, task.key, task.parentKey, task.label, task.effort, task.priority, task.milestone, task.category])).toEqual([
      [2, '1.001', null, 'Préparer le socle', null, 'Haute', '1. Bases : socle', 'Socle'],
      [3, '1.001.1', '1.001', 'Créer le modèle', 0.5, 'Haute', '1. Bases : socle', 'Socle'],
      [4, '1.001.2', '1.001', 'Brancher le modèle', 3, 'haute', '2. Suite', 'Socle'],
      [5, '1.002', null, 'Écran « liste » ; filtres', null, 'Basse', '2. suite', 'Écrans'],
    ]);
    expect(table.tasks[3].description).toBe('### Critères\n\n- [ ] « a » ; b\n- [ ] dépend de 1.001.1');
    expect(table.tasks[1].description).toBeNull();
  });

  it('gives each priority, milestone and category once (same name), as first written', () => {
    const table = readTaskImport(TABLE);
    expect(table.priorities).toEqual(['Haute', 'Basse']);
    expect(table.milestones).toEqual(['1. Bases : socle', '2. Suite']);
    expect(table.categories).toEqual(['Socle', 'Écrans']);
  });

  it('makes « Dépend de » links « bloque » (the dependency blocks the task), « Bloque » not read, and « Relative à » links once per pair', () => {
    const table = readTaskImport(TABLE);
    expect(table.blocks).toEqual([
      { blockerKey: '1.001.1', blockedKey: '1.001.2' },
      { blockerKey: '1.001', blockedKey: '1.002' },
      { blockerKey: '1.001.2', blockedKey: '1.002' },
    ]);
    expect(table.relations).toEqual([
      { taskKey: '1.001', otherKey: '1.002' },
      { taskKey: '1.001.2', otherKey: '1.002' },
    ]);
  });

  it('counts the IDs of the table in the descriptions, the other numbers left out', () => {
    expect(readTaskImport(TABLE).references).toBe(3);
  });

  it('refuses each invalid row, with its line and ID', () => {
    const table = readTaskImport(
      csv([
        row({ ID: '1.001', Tâche: 'x'.repeat(251), Points: 'trois' }),
        row({ ID: '1.001', Tâche: 'Doublon', Points: '-1' }),
        row({ ID: '1.003', Parente: '1.009', Tâche: 'Sans parente', Priorité: 'p'.repeat(251), 'Dépend de': '1.008', 'Relative à': '1.003' }),
        row({ ID: '1.004', Parente: '1.005', Tâche: 'Avant sa parente' }),
        row({ ID: '1.005', Tâche: 'Parente après', 'Dépend de': '1.006' }),
        row({ ID: '1.006', Tâche: 'Boucle', 'Dépend de': '1.005' }),
        row({ Tâche: 'Sans ID' }),
        row({ ID: '1.007', Tâche: '', Description: 'x'.repeat(65_537) }),
      ]),
    );
    expect(table.errors).toEqual([
      { line: 2, key: '1.001', message: 'Tâche : 250 caractères maximum.' },
      { line: 2, key: '1.001', message: 'Points : Nombre attendu.' },
      { line: 3, key: '1.001', message: 'ID « 1.001 » déjà donné ligne 2.' },
      { line: 3, key: '1.001', message: 'Points : L’effort ne peut pas être négatif.' },
      { line: 4, key: '1.003', message: 'Priorité : 250 caractères maximum.' },
      { line: 4, key: '1.003', message: 'Tâche parente « 1.009 » absente du tableau.' },
      { line: 4, key: '1.003', message: 'Dépend de : « 1.008 » absente du tableau.' },
      { line: 4, key: '1.003', message: 'Relative à : une tâche ne peut pas être liée à elle-même.' },
      { line: 5, key: '1.004', message: 'La tâche parente « 1.005 » doit précéder sa sous-tâche dans le tableau.' },
      { line: 7, key: '1.006', message: 'Dépend de : « 1.005 » : Ce lien créerait une boucle.' },
      { line: 8, key: null, message: 'ID manquant.' },
      { line: 9, key: '1.007', message: 'Tâche : Le libellé est requis.' },
      { line: 9, key: '1.007', message: 'Description : Texte trop long.' },
    ]);
  });

  it('accepts as parent, link or reference an ID of the project out of the table (its « ID d’import »)', () => {
    const table = readTaskImport(csv([row({ ID: '2', Parente: '1', Tâche: 'Nouvelle', 'Dépend de': '1', 'Relative à': '9', Description: 'Après 1.' })]), new Set(['1']));
    expect(table.errors.map((error) => error.message)).toEqual(['Relative à : « 9 » absente du tableau.']);
    expect(table.tasks[0].parentKey).toBe('1');
    expect(table.blocks).toEqual([{ blockerKey: '1', blockedKey: '2' }]);
    expect(table.references).toBe(1);
  });

  it('refuses a table without one of its columns, or without rows', () => {
    expect(readTaskImport('ID;Tâche\n1.001;A').errors.map((error) => error.message)).toContain('Colonne « Dépend de » absente.');
    expect(readTaskImport(csv([])).errors).toEqual([{ line: null, key: null, message: 'Aucune tâche à importer.' }]);
  });
});

describe('references and inheritance of the tasks imported', () => {
  /** References of the IDs 1.001, 1.001.2 and « A-7 ». */
  const REFERENCES = new Map([
    ['1.001', taskReferenceLink({ id: 'a', number: 1 })],
    ['1.001.2', taskReferenceLink({ id: 'b', number: 3 })],
    ['A-7', taskReferenceLink({ id: 'c', number: 7 })],
  ]);

  /**
   * Text once its IDs are replaced.
   * @param {string} text Text.
   * @returns {string} Text.
   */
  const replaced = (text: string) => withTaskReferences(text, REFERENCES).text;

  it('replaces each ID of the table, whatever its form, by a link to its task, by its id, showing its number', () => {
    expect(withTaskReferences('Après 1.001 et 1.001.2, puis A-7. Pas 1.001.3, ni 21.0012, ni v1.001.', REFERENCES)).toEqual({
      text: 'Après [#1](?task=a) et [#3](?task=b), puis [#7](?task=c). Pas 1.001.3, ni 21.0012, ni v1.001.',
      count: 3,
    });
    expect(taskReferenceLink({ id: 'a', number: 1 }, 'Projet #1')).toBe('[Projet #1](?task=a)');
  });

  it('leaves an ID followed by a digit, or by « , » or « . » and a digit', () => {
    expect(replaced('1.001,5 ; 1.0012 ; 1.001.25 ; 1.001, 1.001.')).toBe('1.001,5 ; 1.0012 ; 1.001.25 ; [#1](?task=a), [#1](?task=a).');
  });

  it('leaves the code blocks as they are', () => {
    expect(replaced('Voir 1.001.\n\n```ts\nconst v = 1.001;\n```\n\nPuis 1.001.2.')).toBe('Voir [#1](?task=a).\n\n```ts\nconst v = 1.001;\n```\n\nPuis [#3](?task=b).');
    expect(replaced('~~~\n1.001\n~~~\n1.001')).toBe('~~~\n1.001\n~~~\n[#1](?task=a)');
    expect(replaced('```\n1.001 non fermé')).toBe('```\n1.001 non fermé');
  });

  it('leaves the inline code as it is', () => {
    expect(replaced('`1.002 1.001` et ``a ` 1.001`` puis 1.001')).toBe('`1.002 1.001` et ``a ` 1.001`` puis [#1](?task=a)');
  });

  it('leaves the addresses as they are', () => {
    expect(replaced('https://ex.com/v/1.001 <https://ex.com/1.001> www.ex.com/1.001 ex.com/1.001?v=1.001&w=1.001')).toBe(
      'https://ex.com/v/1.001 <https://ex.com/1.001> www.ex.com/1.001 ex.com/1.001?v=1.001&w=1.001',
    );
  });

  it('leaves the markdown links as they are, their text too', () => {
    expect(replaced('[1.001](http://a) ![1.001](img.png) [voir 1.001][ref]\n[ref]: http://a/1.001\n[#1](?task=a)')).toBe(
      '[1.001](http://a) ![1.001](img.png) [voir 1.001][ref]\n[ref]: http://a/1.001\n[#1](?task=a)',
    );
  });

  it('leaves an ID after « / # [ ? & = »', () => {
    expect(replaced('#1.001 [1.001 a/1.001 ?1.001 &1.001 =1.001')).toBe('#1.001 [1.001 a/1.001 ?1.001 &1.001 =1.001');
  });

  it('makes a sub-task follow the priority and the milestone of its parent when they are the same (by name), its own otherwise', () => {
    const [parent, same, other] = readTaskImport(TABLE).tasks;
    expect(importedTaskInherits(same, parent)).toEqual({ priority: true, milestone: true });
    expect(importedTaskInherits(other, parent)).toEqual({ priority: true, milestone: false });
    expect(importedTaskInherits({ ...same, priority: null }, parent)).toEqual({ priority: false, milestone: true });
  });
});
