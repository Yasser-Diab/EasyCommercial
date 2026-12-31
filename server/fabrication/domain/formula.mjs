const allowed = new Set(['W', 'H', 'W1', 'H1', 'W2', 'H2', 'W3', 'H3', 'W4', 'H4', 'J', 'K', 'A', 'D', 'N']);
const functions = new Set(['IF', 'MIN', 'MAX', 'ABS', 'ROUND', 'CEILING', 'FLOOR', 'SQRT', 'PI', 'SIN', 'COS', 'ASIN', 'ATAN', 'DEGREES', 'RADIANS', 'AND', 'OR', 'NOT']);
const precedence = {'=':1, '<>':1, '<':1, '>':1, '<=':1, '>=':1, '+':2, '-':2, '*':3, '/':3, '^':4};

export function parseFormula(input) {
  if (typeof input !== 'string' || input.length > 1000) throw new Error('Invalid formula length');
  const source = input.trim().replace(/^=/, '').toUpperCase();
  const lex = /\s*(\d+(?:\.\d*)?|\.\d+|[A-Z][A-Z0-9]*|<=|>=|<>|[-+*/^=(),<>])/gy;
  const tokens = [];
  while (lex.lastIndex < source.length) {
    const next = lex.exec(source);
    if (!next || tokens.length >= 350) throw new Error('Unsupported formula syntax');
    tokens.push(next[1]);
  }
  let offset = 0;
  function take(expected) {
    const token = tokens[offset++];
    if (!token || (expected && token !== expected)) throw new Error('Incomplete formula');
    return token;
  }
  function atom() {
    const token = take();
    if (token === '+' || token === '-') return {kind:'unary', token, value:expression(4)};
    if (token === '(') {
      const result = expression(1);
      take(')');
      return result;
    }
    if (/^\d|^\./.test(token)) return {kind:'number', value:Number(token)};
    if (allowed.has(token)) return {kind:'variable', token};
    if (!functions.has(token)) throw new Error('Unsupported formula name ' + token);
    take('(');
    const args = [];
    if (tokens[offset] !== ')') {
      args.push(expression(1));
      while (tokens[offset] === ',') { take(','); args.push(expression(1)); }
    }
    take(')');
    const fixed = {IF:3,ABS:1,ROUND:2,CEILING:2,FLOOR:2,SQRT:1,PI:0,SIN:1,COS:1,ASIN:1,ATAN:1,DEGREES:1,RADIANS:1,NOT:1};
    if ((token in fixed && fixed[token] !== args.length) || (!(token in fixed) && !args.length)) throw new Error('Invalid arguments for ' + token);
    return {kind:'function', token, args};
  }
  function expression(minimum) {
    let left = atom();
    while ((precedence[tokens[offset]] ?? 0) >= minimum) {
      const token = take();
      const right = expression(precedence[token] + (token === '^' ? 0 : 1));
      left = {kind:'binary', token, left, right};
    }
    return left;
  }
  const tree = expression(1);
  if (offset !== tokens.length) throw new Error('Unexpected formula token ' + tokens[offset]);
  return tree;
}

const arithmetic = {
  '+':(a,b)=>a+b, '-':(a,b)=>a-b, '*':(a,b)=>a*b, '/':(a,b)=>a/b, '^':(a,b)=>a**b,
  '=':(a,b)=>a===b, '<>':(a,b)=>a!==b, '<':(a,b)=>a<b, '>':(a,b)=>a>b, '<=':(a,b)=>a<=b, '>=':(a,b)=>a>=b,
};
const numeric = {
  MIN:Math.min, MAX:Math.max, ABS:Math.abs, SQRT:Math.sqrt, PI:()=>Math.PI, SIN:Math.sin, COS:Math.cos,
  ASIN:Math.asin, ATAN:Math.atan, DEGREES:a=>a*180/Math.PI, RADIANS:a=>a*Math.PI/180,
  ROUND:(a,b)=>Math.sign(a)*Math.round((Math.abs(a)+Number.EPSILON)*10**b)/10**b,
  CEILING:(a,b)=>Math.ceil(a/b)*b, FLOOR:(a,b)=>Math.floor(a/b)*b,
};

export function evaluateFormula(tree, values) {
  function evaluate(node) {
    switch (node.kind) {
      case 'number': return node.value;
      case 'variable': {
        const value = values[node.token];
        if (!Number.isFinite(value)) throw new Error('Enter ' + node.token);
        return value;
      }
      case 'unary': return (node.token === '-' ? -1 : 1) * evaluate(node.value);
      case 'binary': return arithmetic[node.token](evaluate(node.left), evaluate(node.right));
      case 'function': {
        if (node.token === 'IF') return evaluate(node.args[0]) ? evaluate(node.args[1]) : evaluate(node.args[2]);
        if (node.token === 'AND') return node.args.every(evaluate);
        if (node.token === 'OR') return node.args.some(evaluate);
        if (node.token === 'NOT') return !evaluate(node.args[0]);
        return numeric[node.token](...node.args.map(evaluate));
      }
      default: throw new Error('Unknown expression');
    }
  }
  const result = evaluate(tree);
  if (!Number.isFinite(result)) throw new Error('Formula must return a finite number');
  return result;
}

export const measureNames = [...allowed].filter(name => !['W','H','N'].includes(name));
export function calculate(input, values) {
  return evaluateFormula(parseFormula(input), values);
}
