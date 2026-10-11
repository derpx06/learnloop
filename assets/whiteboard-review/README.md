# Whiteboard review images

Screenshots from testing the whiteboard (AI sketchpad, professor drawing, mascot), in the order they were taken.

| # | Image | What it shows |
|---|---|---|
| 1 | [01-course-page-ai-triangle-looping.png](01-course-page-ai-triangle-looping.png) | Course Whiteboard page, AI sketchpad: 'Draw a right triangle…'. Before the history-format fix: drew one step per request and never finished. |
| 2 | [02-course-page-ai-triangle-fixed.png](02-course-page-ai-triangle-fixed.png) | Same request after the fix: triangle, labels and a²+b²=c² in 2 requests. |
| 3 | [03-course-hub-whiteboard-card.png](03-course-hub-whiteboard-card.png) | Course hub with the new Whiteboard card. |
| 4 | [04-course-page-fullscreen-desktop.png](04-course-page-fullscreen-desktop.png) | Course Whiteboard page filling the window (desktop). |
| 5 | [05-course-page-fullscreen-mobile.png](05-course-page-fullscreen-mobile.png) | Course Whiteboard page on a phone-sized screen. |
| 6 | [06-classroom-tabs-sketchpad.png](06-classroom-tabs-sketchpad.png) | Classroom whiteboard with Lesson board / AI sketchpad tabs (since replaced). |
| 7 | [07-classroom-sketchpad-ai-triangle.png](07-classroom-sketchpad-ai-triangle.png) | Classroom AI sketchpad: AI drew a labelled triangle. |
| 8 | [08-professor-drawing-on-sketchpad.png](08-professor-drawing-on-sketchpad.png) | Professor's lesson drawing (triangle, labels, LaTeX) mirrored onto the sketchpad. |
| 9 | [09-professor-drawing-on-course-page.png](09-professor-drawing-on-course-page.png) | The professor's drawing, shown later on the course Whiteboard page (shared board). |
| 10 | [10-mascot-professor-writing.png](10-mascot-professor-writing.png) | Mascot writing while the professor draws. |
| 11 | [11-mascot-professor-explaining.png](11-mascot-professor-explaining.png) | Mascot pointing with the professor's spoken line in its bubble. |
| 12 | [12-mascot-ai-thinking.png](12-mascot-ai-thinking.png) | Mascot thinking while the sketchpad AI works. |
| 13 | [13-mascot-ai-writing.png](13-mascot-ai-writing.png) | Mascot writing with the AI's current step. |
| 14 | [14-mascot-ai-explaining.png](14-mascot-ai-explaining.png) | Mascot pointing after the AI finished. |
| 15 | [15-mascot-idle.png](15-mascot-idle.png) | Mascot resting in the corner. |
| 16 | [16-trie-01-before-fix-no-drawing.png](16-trie-01-before-fix-no-drawing.png) | 'explain a simple example of trie on white board' before fixes: director sent the user to the interactive tool; nothing drawn. |
| 17 | [17-trie-02-director-fixed-cut-off.png](17-trie-02-director-fixed-cut-off.png) | After the director fix: drew, but stopped at the 8-action cap (root and two edges). |
| 18 | [18-trie-03-24-cap-staircase.png](18-trie-03-24-cap-staircase.png) | Cap 24: trie drawn as a staircase with tiny separate letters; last node missing. |
| 19 | [19-trie-04-letters-in-nodes.png](19-trie-04-letters-in-nodes.png) | Letters inside nodes, proper tree for cat/car/apple. |
| 20 | [20-math-solve-3x-plus-7.png](20-math-solve-3x-plus-7.png) | 'solve 3x + 7 = 22': problem, LaTeX steps, boxed answer. |
| 21 | [21-trie-search-car-trace.png](21-trie-search-car-trace.png) | 'how does searching for the word car work': path Root→c→a→r with numbered steps. |
| 22 | [22-BUG-table-crashed-board.png](22-BUG-table-crashed-board.png) | 'compare a trie with a hash map': table crashed the sketchpad (since fixed). |
| 23 | [23-trie-05-final-run.png](23-trie-05-final-run.png) | Final run: trie example. |
| 24 | [24-compare-trie-hashmap-table.png](24-compare-trie-hashmap-table.png) | Comparison table, after the crash fix (drawn over the old trie). |
| 25 | [25-prefix-ca-check.png](25-prefix-ca-check.png) | 'how do we check if any word starts with ca': path with steps (text overlaps nodes). |
| 26 | [26-AUDIT-code-board-closed.png](26-AUDIT-code-board-closed.png) | Audit: 'show me the code to insert a word': code drawn, then the session closed and the board went back to the slide. |
| 27 | [27-AUDIT-graph-search-time.png](27-AUDIT-graph-search-time.png) | Audit: 'draw a graph of how search time grows': axes, O(L) line, title. |
| 28 | [28-AUDIT-learner-answer-not-seen.png](28-AUDIT-learner-answer-not-seen.png) | Audit: learner wrote 'Search in trie = O(1)' (wrong) and asked if it's correct; professor praised its own graph instead. |
| 29 | [29-AUDIT-hypotenuse-overlapping.png](29-AUDIT-hypotenuse-overlapping.png) | Audit before layout fixes: correct maths, but formulas overlap the steps and the final answer is missing. |
| 30 | [30-FIXED-learner-answer-corrected.png](30-FIXED-learner-answer-corrected.png) | After fix: learner wrote 'Search in trie = O(1)'; professor saw it, said it's wrong, and wrote the O(L) correction under it. |
| 31 | [31-AUDIT-code-text-on-top.png](31-AUDIT-code-text-on-top.png) | Before the overlap guard: explanation lines drawn on top of the code block. |
| 32 | [32-FIXED-code-clean.png](32-FIXED-code-clean.png) | After the overlap guard: code block readable; the board stayed open (no session close). |
| 33 | [33-FIXED-hypotenuse-steps.png](33-FIXED-hypotenuse-steps.png) | After measuring text by content: labels stay on the triangle, steps flow down cleanly. |
| 34 | [34-FIXED-hypotenuse-answer-box.png](34-FIXED-hypotenuse-answer-box.png) | Answer box moved clear of the formulas. |
| 35 | [35-AUDIT-trie-nodes-no-edges.png](35-AUDIT-trie-nodes-no-edges.png) | Professor drew nodes only (it planned to continue next turn). |
| 36 | [36-FIXED-trie-complete.png](36-FIXED-trie-complete.png) | After the 'complete visual in one turn' rule: full trie with edges, letters, and end-of-word flags. |
