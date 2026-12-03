import { fileURLToPath } from 'node:url';
import { join, relative, dirname } from 'node:path';
import { describe, it, expect } from 'vitest';
import ts from 'typescript';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..', '..', '..');

const HOME = 'packages/engine/src/model/tables.ts';

const MOVES = 'packages/engine/src/model/table-forms.ts';

const OWN = new Set(['columns', 'key']);

function program(project: string): ts.Program {
  const path = join(root, project, 'tsconfig.json');
  const config = ts.readConfigFile(path, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, dirname(path));
  const options: ts.CompilerOptions = {
    ...parsed.options,
    composite: false,
    rootDir: undefined,
    noEmit: true,
    paths: {
      '@vtt/schema': [join(root, 'packages/schema/src/index.ts')],
      '@vtt/engine': [join(root, 'packages/engine/src/index.ts')],
      '@vtt/engine/samples': [join(root, 'packages/engine/src/samples.ts')],
    },
  };
  return ts.createProgram({ rootNames: parsed.fileNames, options });
}

const MUTATES = new Set(['push', 'splice', 'sort', 'unshift', 'pop']);

function writes(node: ts.Node): boolean {
  let at: ts.Node = node;
  while (ts.isNonNullExpression(at.parent) || ts.isParenthesizedExpression(at.parent)) at = at.parent;
  const parent = at.parent;
  if (ts.isBinaryExpression(parent) && parent.left === at) return parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
  if (ts.isDeleteExpression(parent)) return true;
  return ts.isPropertyAccessExpression(parent) && MUTATES.has(parent.name.text);
}

const isTable = (type: ts.Type): boolean =>
  (type.isUnion() ? type.types : [type]).some(one => Boolean(one.getProperty('rows') && one.getProperty('shape') && one.getProperty('columns')));

function readings(project: string): { at: string; text: string }[] {
  const prog = program(project);
  const checker = prog.getTypeChecker();
  const schema = prog.getSourceFiles().some(file => file.fileName.endsWith('packages/schema/src/world.ts'));
  if (!schema) throw new Error(`${project}: схема взята не из исходников`);
  const out: { at: string; text: string }[] = [];
  for (const file of prog.getSourceFiles()) {
    const name = relative(root, file.fileName);
    if (!name.startsWith(`${project}/src/`) || /\.test\.tsx?$/.test(name)) continue;
    const visit = (node: ts.Node): void => {
      let receiver: ts.Type | undefined;
      if (ts.isPropertyAccessExpression(node) && OWN.has(node.name.text) && !writes(node)) receiver = checker.getTypeAtLocation(node.expression);
      else if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const prop = node.propertyName ?? node.name;
        if (ts.isIdentifier(prop) && OWN.has(prop.text)) receiver = checker.getTypeAtLocation(node.parent);
      }
      if (receiver && isTable(checker.getNonNullableType(receiver))) {
        const { line } = file.getLineAndCharacterOfPosition(node.getStart());
        out.push({ at: `${name}:${line + 1}`, text: node.getText().slice(0, 60) });
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return out;
}

describe('колонки и вид ключа таблицы читаются только через model/tables.ts (запись сырой таблицы — дело редактора, таблицу набора с колонками не пропустит схема)', () => {
  it('движок и веб не читают table.columns и table.key мимо columnsOf / keyOf — у таблицы набора их нет', () => {
    const found = [...readings('packages/engine'), ...readings('apps/web')];
    expect(found.filter(one => one.at.startsWith(HOME)).length, 'сторож обязан видеть законные чтения в tables.ts').toBeGreaterThan(0);
    expect(found.filter(one => !one.at.startsWith(HOME) && !one.at.startsWith(MOVES)).map(one => `${one.at} ${one.text}`)).toEqual([]);
  }, 60_000);
});
