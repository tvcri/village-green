'use strict'

// Usernames and emails identify people, so two of them match only when they
// are the same characters, ignoring the case of A-Z. The columns' collation
// (utf8mb4_0900_ai_ci) is looser than that: it also ignores accents, character
// width and some invisible characters. Queries still use it to reach the
// index, and the result is then checked with this.
//
// Only A-Z is folded: toLowerCase() also turns a few other characters into
// ASCII letters (the Kelvin sign becomes k).
const foldCase = (value) => value.replace(/[A-Z]/g, c => c.toLowerCase())

function sameIdentifier (a, b) {
  return typeof a === 'string' && typeof b === 'string' && foldCase(a) === foldCase(b)
}

module.exports = { sameIdentifier }
