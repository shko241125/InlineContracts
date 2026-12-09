function accepts(n) {
  return n >= 0 && n < 10
}
BEGIN { print accepts(n) ? "true" : "false" }
