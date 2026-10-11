"""python test_director.py: the layout data the LLM returns is normalised into something the renderer can draw."""
from director import norm, complete

q = norm({"layout": "quiz", "title": "Quick check", "question": "Which?", "options": ["a", "b", "c"], "answer": "B", "narration": "x"})
assert q["answer"] == 1 and complete(q)
p = norm({"layout": "pie", "title": "t", "slices": [{"label": "a", "p": "60%"}, {"label": "b", "p": 40}], "narration": "x"})
assert [s["p"] for s in p["slices"]] == [60.0, 40.0] and complete(p)
e = norm({"layout": "equation", "title": "t", "terms": ["D", {"t": "S", "note": "speed"}], "ops": ["="], "narration": "x"})
assert e["terms"][0] == {"t": "D"} and complete(e)
assert not complete(norm({"layout": "linechart", "title": "t", "points": [{"x": "1", "y": 2}], "narration": "x"}))
assert norm({"layout": "nonsense", "title": "t", "myth": "m", "fact": "f", "narration": "x"})["layout"] == "mythfact"
print("ok")
assert [b["pose"] for b in norm({"layout": "quote", "quote": "q", "title": "t", "narration": "x", "side": "left",
        "beats": [{"at": 0, "pose": "point_left"}, {"at": 0.5, "pose": "idea"}]})["beats"]] == ["point_right", "idea"]
print("ok")
assert [b["pose"] for b in norm({"layout": "quote", "quote": "q", "title": "t", "narration": "x", "side": "left",
        "beats": [{"at": 0, "pose": "point_left"}, {"at": 0.5, "pose": "point_right"}]})["beats"]] == ["point_right"]
print("ok")
from director import Director
fixed = Director.autofix(None, [norm({"layout": "quote", "quote": "q", "title": "t", "narration": "x", "side": "right", "beats": [{"at": 0, "pose": "happy"}]})])[0]
assert [b["pose"] for b in fixed["beats"]] == ["happy", "point_left"]
print("ok")
m = norm({"layout": "quiz", "title": "*Next* step", "question": "Light *inside* a drop?", "options": ["a", "*b*"], "answer": 1, "narration": "What *happens*?"})
assert m["question"] == "Light inside a drop?" and m["options"][1] == "b" and m["narration"] == "What happens?" and m["title"] == "Next step"
print("ok")
# style notes the model copies into labels are dropped
m = norm({"layout": "mindmap", "title": "Source & Filter", "center": "Your Voice", "nodes": ["Pitch (Orange)", "Timbre (orange)", "Vocal Tract"], "narration": "Your voice has a source (highlighted) and a filter."})
assert m["nodes"][:2] == ["Pitch", "Timbre"] and "(highlighted)" not in m["narration"], m
print("ok")
