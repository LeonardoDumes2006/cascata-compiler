// Exemplo Cascata: erros propositais para demonstracao no Playground e na CLI
const int LIMITE = 10;
int x = 5;
int x = 8; // Erro semantico: redeclaracao no mesmo escopo

LIMITE = 20; // Erro semantico: tentativa de reatribuir constante
y = x + 1; // Erro semantico: identificador nao declarado

int truncado = x / 2; // Erro semantico: divisao retorna double, exige int(...)
if (x) { // Erro semantico: condicao deve ser boolean
    print("ok", truncado);
}
