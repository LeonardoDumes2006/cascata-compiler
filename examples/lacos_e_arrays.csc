// Exemplo Cascata: lacos for, do-while, vetores 1D e matrizes 2D
const int TAM = 3;
int[] notas = [7, 8, 9];
int[2][2] matriz = [[1, 2], [3, 4]];
int somaVetor = 0;
int somaMatriz = 0;

for (int i = 0; i < TAM; i = i + 1) {
    somaVetor = somaVetor + notas[i];
}

int lin = 0;
do {
    int col = 0;
    while (col < 2) {
        somaMatriz = somaMatriz + matriz[lin][col];
        col = col + 1;
    }
    lin = lin + 1;
} while (lin < 2);

double media = somaVetor / TAM;
if (media >= 7.0 && somaMatriz == 10) {
    print("Aprovado! Media:", media, "Soma Matriz:", somaMatriz);
} else if (media >= 5.0) {
    print("Recuperacao! Media:", media);
} else {
    print("Reprovado! Media:", media);
}
