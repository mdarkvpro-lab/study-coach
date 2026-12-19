# Judge rubric: question quality

The judge reads the chapter and one quiz, and answers four yes/no questions for every quiz question.
A "no" needs a one-line reason that quotes or points to the chapter.

1. **supported**: the chapter states or clearly implies the marked answer. Outside knowledge does not count.
2. **one_right_answer**: exactly one choice is right; the other three are clearly wrong by the chapter, not
   just "less good".
3. **understanding**: the question tests an idea from the chapter (why, when, what happens if), not a copied
   phrase, a number or a heading name.
4. **clear**: a student who read the chapter knows what is being asked; no double negatives, no "all of the
   above", choices of similar length and form.

Case score = share of "yes" over all questions and all four criteria. A case passes the judge at 0.8 or more.
The code checks (schema, count, ids, 4 choices, topics, weak-topic focus) run first; a case that fails them gets
no judge call and fails.
