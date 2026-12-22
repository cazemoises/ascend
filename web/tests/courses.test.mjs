import assert from 'node:assert/strict'
import test from 'node:test'

import { brDay, exercisesLine, itemPath, move, nextLesson, parseEmails, progressLine, returnPath, slugify } from '../src/lib/courses.ts'

test('course address comes from the title', () => {
  assert.equal(slugify('Modelagem e POO na prática'), 'modelagem-e-poo-na-pratica')
  assert.equal(slugify('  C# — do zero! '), 'c-do-zero')
})

test('days are shown as written, whatever the time zone', () => {
  assert.equal(brDay('2027-01-01'), '01/01/2027')
})

test('progress line for who has the course and who does not', () => {
  const c = { lessons: 7, lessons_done: 1, exercises: 1, exercises_solved: 0 }
  assert.equal(progressLine({ ...c, open: false }), '7 aulas, 1 exercício')
  assert.equal(progressLine({ ...c, open: true }), '1 de 7 aulas, 0 de 1 exercício')
})

test('the next lesson skips the ones done and the locked ones', () => {
  const l = (id, open, done) => ({ id, open, done })
  assert.equal(nextLesson([l('a', true, true), l('b', false, false), l('c', true, false)]).id, 'c')
  assert.equal(nextLesson([l('a', true, true)]), null)
})

test('an exercise opened from a lesson knows the way back', () => {
  const path = itemPath({ kind: 'challenge', ref: 'x1' }, 'poo', 'l1')
  assert.equal(path, '/challenges/x1?curso=poo&aula=l1')
  assert.equal(returnPath(new URLSearchParams(path.split('?')[1])), '/cursos/poo/aulas/l1')
  assert.equal(returnPath(new URLSearchParams('curso=poo')), null)
})

test('pasted e-mails are cleaned and not repeated', () => {
  assert.deepEqual(parseEmails('Ana <ana@x.com>, BETO@x.com;\nana@x.com\n'), ['ana@x.com', 'beto@x.com'])
})

test('moving stops at the ends', () => {
  assert.deepEqual(move(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c'])
  assert.deepEqual(move(['a', 'b'], 0, -1), ['a', 'b'])
})

test('exercises of a lesson: solved count only once it is open', () => {
  assert.equal(exercisesLine({ open: false, exercises: 1, exercises_solved: 0 }), '1 exercício')
  assert.equal(exercisesLine({ open: true, exercises: 2, exercises_solved: 1 }), '1 de 2 exercícios')
  assert.equal(exercisesLine({ open: true, exercises: 0, exercises_solved: 0 }), '')
})
