#include <cstdlib>
#include <iostream>

int main(int argc, char **argv) {
    if (argc != 2) return 2;
    int n = std::atoi(argv[1]);
    std::cout << std::boolalpha << (n >= 0 && n < 10) << '\n';
}
