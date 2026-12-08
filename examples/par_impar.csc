// Programa Exemplo em Cascata: verifica pares e impares no intervalo de A e B
const int DIVISOR = 2;
int a;
int b;
int c;
double d;
int[] historico = [0, 0];
int[2][2] matriz;

input(a);
input(b);

if (a < b) {
    while (a < b) {
        d = a / DIVISOR;
        if (d != int(d)) {
            print("valor de A e Impar: ", a);
        } else {
            print("valor de A e Par: ", a);
        }
        a = a + 1;
    } // final do while
} else {
    if (a == b) {
        print("A e Igual a B: ", a, b);
    } else {
        print("A e Maior que B: ", a, b);
    }
} // final do else e do programa
