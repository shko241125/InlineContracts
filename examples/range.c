#include <stdio.h>
#include <stdlib.h>

int main(int argc, char **argv) {
    if (argc != 2) return 2;
    int n = atoi(argv[1]);
    puts(n >= 0 && n < 10 ? "true" : "false");
    return 0;
}
