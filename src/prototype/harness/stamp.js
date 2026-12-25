const { execFileSync } = require('node:child_process');
const { realpathSync } = require('node:fs');
const { isAbsolute, relative, sep } = require('node:path');

const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });

function trackedLabels(cwd) {
  const root = realpathSync(git(cwd, 'rev-parse', '--show-toplevel').trim());
  const tracked = new Set(git(root, 'ls-files', '-z').split('\0').filter(Boolean));
  return (file) => {
    let real;
    try {
      real = realpathSync(file);
    } catch {
      return undefined;
    }
    const rel = relative(root, real);
    if (
      rel === '..' ||
      rel.startsWith(`..${sep}`) ||
      isAbsolute(rel) ||
      rel.split(sep).includes('node_modules')
    )
      return undefined;
    const posix = rel.split(sep).join('/');
    return tracked.has(posix) ? posix : undefined;
  };
}

let labelOf;
const labels = new Map();

function labelFor(file, cwd) {
  labelOf ??= trackedLabels(cwd);
  if (!labels.has(file)) labels.set(file, labelOf(file));
  return labels.get(file);
}

function rootName(name) {
  let node = name;
  while (node.type === 'JSXMemberExpression') node = node.object;
  return node.type === 'JSXIdentifier' ? node.name : undefined;
}

function fromReactNative(path, name) {
  const binding = path.scope.getBinding(name);
  const declaration = binding?.path.parent;
  return Boolean(
    binding &&
      declaration?.type === 'ImportDeclaration' &&
      declaration.source.value === 'react-native'
  );
}

module.exports = function prototypeStamps({ types: t }) {
  const active = Boolean(process.env.EXPO_BASE_URL);
  return {
    name: 'prototype-stamps',
    visitor: {
      JSXOpeningElement(path, state) {
        if (!active || !state.filename || !path.node.loc) return;
        const label = labelFor(state.filename, state.cwd || process.cwd());
        if (!label) return;
        const root = rootName(path.node.name);
        const host = path.node.name.type === 'JSXIdentifier' && /^[a-z]/.test(root);
        if (!root || !(host || fromReactNative(path, root))) return;
        const key = host ? 'data-src' : 'dataSet';
        if (path.node.attributes.some((a) => a.type === 'JSXAttribute' && a.name.name === key))
          return;
        const value = `${label}:${path.node.loc.start.line}`;
        const expression = host
          ? t.stringLiteral(value)
          : t.objectExpression([t.objectProperty(t.identifier('src'), t.stringLiteral(value))]);
        path.node.attributes.unshift(
          t.jsxAttribute(t.jsxIdentifier(key), t.jsxExpressionContainer(expression))
        );
      },
    },
  };
};
