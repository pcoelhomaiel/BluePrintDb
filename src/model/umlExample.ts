import { COLORS, emptyDiagram } from './operations';
import { packageAround } from './packages';
import type { Diagram, Rect } from './types';
import { addClassLink, addPackage, makeClass, makeMember, updateLink, updateLinkEnd, updatePackage } from './uml';
import { fittedClassSize, parseSignature } from './umlGeometry';
import type { ClassBox, ClassKind, LinkEnd, LinkKind, Section } from './umlTypes';

const colorOf = (name: string) => COLORS.find((c) => c.name === name)!.value;

/** An academic API in layers: a package for each, with the classes inside and the lines between them. */
export function exampleClassDiagram(): Diagram {
  const read = (section: Section, lines: string[]) => lines.map((line) => makeMember(parseSignature(line, section) ?? {}));
  /** Placed by the middle of its top edge, so columns line up whatever the widths. */
  const at = (
    middle: number, y: number, color: string, kind: ClassKind, name: string, attributes: string[], operations: string[] = [],
    over: Partial<ClassBox> = {},
  ): ClassBox => {
    const box = makeClass(kind, {
      name, color, attributes: read('attributes', attributes), operations: read('operations', operations), ...over,
    });
    const size = fittedClassSize(box);
    return { ...box, ...size, x: Math.round(middle - size.width / 2), y };
  };

  const [api, application, repositories, domain] = ['Sky', 'Turquoise', 'Lilac', 'Yellow'].map(colorOf);
  const [left, right] = [280, 860];
  const estudantes = at(left, 0, api, 'class', 'EstudantesController', ['- _service: IEstudanteService'], [
    '+ GetById(id: Guid): Task<IActionResult>', '+ Post(dto: CriarEstudanteDto): Task<IActionResult>',
  ]);
  const notas = at(right, 0, api, 'class', 'NotasController', ['- _service: INotaService'], [
    '+ Post(dto: LancarNotaDto): Task<IActionResult>', '+ GetMedia(id: Guid): Task<IActionResult>',
  ]);
  const iEstudante = at(left, 270, application, 'interface', 'IEstudanteService', [], [
    '+ Matricular(dto: CriarEstudanteDto): Task<Estudante>', '+ ObterPorId(id: Guid): Task<Estudante?>',
  ]);
  const iNota = at(right, 270, application, 'interface', 'INotaService', [], [
    '+ Lancar(dto: LancarNotaDto): Task<Nota>', '+ CalcularMedia(id: Guid): Task<decimal>',
  ]);
  const estudanteService = at(left, 470, application, 'class', 'EstudanteService', ['- _repo: IEstudanteRepository'], [
    '+ Matricular(dto: CriarEstudanteDto): Task<Estudante>', '+ ObterPorId(id: Guid): Task<Estudante?>',
  ], { isSealed: true });
  const notaService = at(right, 470, application, 'class', 'NotaService', ['- _repo: INotaRepository'], [
    '+ Lancar(dto: LancarNotaDto): Task<Nota>', '+ CalcularMedia(id: Guid): Task<decimal>',
  ], { isSealed: true });
  const estudanteRepo = at(left, 770, repositories, 'interface', 'IEstudanteRepository', [], [
    '+ GetByMatricula(matricula: string): Task<Estudante?>',
  ]);
  const notaRepo = at(right, 770, repositories, 'interface', 'INotaRepository', [], [
    '+ GetByEstudante(id: Guid): Task<IEnumerable<Nota>>',
  ]);
  const repo = at((left + right) / 2, 950, repositories, 'interface', 'IRepository<T>', [], [
    '+ GetById(id: Guid): Task<T?>', '+ GetAll(): Task<IEnumerable<T>>', '+ Add(entity: T): Task', '+ Delete(id: Guid): Task',
  ]);

  const [one, two, three] = [1390, 1760, 2130];
  const base = at(two, 0, domain, 'class', 'BaseEntity', ['# Id: Guid', '# CreatedAt: DateTime', '# UpdatedAt: DateTime?'], ['+ AtualizarData(): void'], {
    isAbstract: true, definition: 'What every entity saved in the database has in common.',
  });
  const pessoa = at(one, 300, domain, 'class', 'Pessoa', ['+ Nome: string', '+ Email: string', '+ Cpf: string', '+ DataNascimento: DateOnly'], [], { isAbstract: true });
  const curso = at(two, 300, domain, 'class', 'Curso', ['+ Nome: string', '+ Codigo: string', '+ CargaHoraria: int = 0']);
  const disciplina = at(three, 300, domain, 'class', 'Disciplina', ['+ Nome: string', '+ Codigo: string', '+ Creditos: int', '+ CursoId: Guid']);
  const estudante = at(one, 590, domain, 'class', 'Estudante', ['+ Matricula: string', '+ Status: StatusMatricula', '+ CursoId: Guid']);
  const nota = at(three, 590, domain, 'class', 'Nota', ['+ EstudanteId: Guid', '+ DisciplinaId: Guid', '+ Valor: decimal', '+ Semestre: string'], ['+ EstaAprovado(): bool']);
  const status = at(one, 850, domain, 'enumeration', 'StatusMatricula', ['Ativo', 'Trancado', 'Formado']);

  let doc: Diagram = {
    ...emptyDiagram('class'), name: 'Academic API',
    classes: [
      estudantes, notas, iEstudante, iNota, estudanteService, notaService, estudanteRepo, notaRepo, repo,
      base, pessoa, curso, disciplina, estudante, nota, status,
    ],
  };
  const wrap = (name: string, color: string, inside: Rect[]) => {
    const added = addPackage(doc, packageAround(inside, name));
    doc = updatePackage(added.doc, added.id, { name, color });
  };
  wrap('API (Controllers)', api, [estudantes, notas]);
  wrap('Application (Services)', application, [iEstudante, iNota, estudanteService, notaService]);
  wrap('Repositories', repositories, [estudanteRepo, notaRepo, repo]);
  wrap('Domain (Entities)', domain, [base, pessoa, curso, disciplina, estudante, nota, status]);

  const link = (kind: LinkKind, a: ClassBox, b: ClassBox, from: Partial<LinkEnd> = {}, to: Partial<LinkEnd> = {}, name = '') => {
    const added = addClassLink(doc, kind, a.id, b.id);
    if ('error' in added) return;
    doc = updateLinkEnd(updateLinkEnd(updateLink(added.doc, added.id, { name }), added.id, 'from', from), added.id, 'to', to);
  };
  link('dependency', estudantes, iEstudante);
  link('dependency', notas, iNota);
  link('realization', estudanteService, iEstudante);
  link('realization', notaService, iNota);
  link('dependency', estudanteService, estudanteRepo);
  link('dependency', notaService, notaRepo);
  link('generalization', estudanteRepo, repo);
  link('generalization', notaRepo, repo);
  for (const entity of [pessoa, curso, disciplina]) link('generalization', entity, base);
  link('generalization', estudante, pessoa);
  link('composition', curso, disciplina, { multiplicity: '1' }, { multiplicity: '1..*' });
  link('association', disciplina, nota, { multiplicity: '1' }, { multiplicity: '*' });
  link('association', estudante, nota, { multiplicity: '1' }, { multiplicity: '*' }, 'recebe');
  link('association', curso, estudante, { multiplicity: '1' }, { multiplicity: '*' });
  return doc;
}
