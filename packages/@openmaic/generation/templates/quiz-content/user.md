Title: {{title}}
Description: {{description}}
Test Points: {{keyPoints}}
Question Count: {{questionCount}}, Difficulty: {{difficulty}}, Question Types: {{questionTypes}}

{{#if learnerBrief}}
## About this student
{{learnerBrief}}

Pitch the questions at this student's level. Where a misunderstanding listed above relates to these test points, include a question whose wrong options let it show.

{{/if}}{{#if diagnosisMap}}
## Diagnosis map (tag every question against it)
{{diagnosisMap}}

Add these fields to every question, using only ids listed above:
- `conceptId`: the concept the question tests.
- For `single` / `multiple` questions, `distractors`: an object mapping EVERY wrong option `value` to the wrong-idea id (from that concept) a student who picks it most likely holds. Design each wrong option so it is exactly what that wrong idea would lead a student to pick. Correct options are not listed.
- For `short_answer` questions, `keyPoints`: 1-4 points a correct answer must make, each `{ "id": "kp-1", "text": "the point", "keywords": ["words or short phrases any one of which shows the point was made"] }`.
Example: {"id":"q1","type":"single","conceptId":"array-assignment","question":"...","options":[...],"answer":["A"],"distractors":{"B":"assign-copies-array","C":"arrays-start-at-one","D":"assign-copies-array"}}

{{/if}}## Language Directive
{{languageDirective}}

Output a JSON array directly (no explanation, no code blocks, no LaTeX). Each choice option MUST be `{ "label": "<content text>", "value": "<one ASCII uppercase letter A-Z>" }`. `value` is an enum A-Z and is never the option content; `label` is the content text and is never just the letter. Never reverse them (invalid: `{ "value": "(6, 2)", "label": "A" }`). `answer` MUST be an array of those `value` letters, never the content text:
[{"id":"q1","type":"single","question":"Question text","options":[{"label":"Option A content","value":"A"},{"label":"Option B content","value":"B"},{"label":"Option C content","value":"C"},{"label":"Option D content","value":"D"}],"answer":["A"]}]
