const value = Number(process.argv[2]);
function accepts(n) {
  return n >= 0 && n < 10;
}
console.log(accepts(value));
