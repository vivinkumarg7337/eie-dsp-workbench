"""A bounded numeric AST interpreter. No Python evaluation or attribute lookups."""
import ast
import operator
import numpy as np

OPS={ast.Add:operator.add,ast.Sub:operator.sub,ast.Mult:operator.mul,ast.Div:operator.truediv}
FUNCS={"sin":np.sin,"cos":np.cos,"tanh":np.tanh,"abs":np.abs,"sqrt":np.sqrt,"exp":np.exp}


def parse(source):
    try:
        root=ast.parse(source,mode="eval").body
    except SyntaxError as exc:
        raise ValueError("Invalid mathematical expression") from exc
    if sum(1 for _ in ast.walk(root))>64:
        raise ValueError("Expression exceeds 64 nodes")
    def build(node):
        if isinstance(node,ast.Constant) and type(node.value) in (int,float) and abs(node.value)<=1e5:
            return lambda t,f:float(node.value)
        if isinstance(node,ast.Name) and node.id in ("t","f","pi"):
            return {"t":lambda t,f:t,"f":lambda t,f:f,"pi":lambda t,f:np.pi}[node.id]
        if isinstance(node,ast.UnaryOp) and type(node.op) in (ast.USub,ast.UAdd):
            op=operator.neg if isinstance(node.op,ast.USub) else operator.pos
            child=build(node.operand)
            return lambda t,f:op(child(t,f))
        if isinstance(node,ast.BinOp) and type(node.op) in OPS:
            left,right=build(node.left),build(node.right);op=OPS[type(node.op)]
            return lambda t,f:op(left(t,f),right(t,f))
        if isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id in FUNCS and len(node.args)==1 and not node.keywords:
            child=build(node.args[0]);fn=FUNCS[node.func.id]
            return lambda t,f:fn(child(t,f))
        raise ValueError("Use t, f, pi, + − * / and sin, cos, abs, sqrt, tanh or exp.")
    return build(root)
