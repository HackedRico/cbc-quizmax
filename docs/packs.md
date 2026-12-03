# Write a question pack

A pack is one JSON file. Put public packs in `packs`. Put packs for an upcoming event in `packs/private`, which git ignores, so players cannot read the answers in the public repo.

```json
{
	"id": "intro-to-claude",
	"title": "Intro to Claude",
	"questions": [
		{
			"prompt": "Which of these is NOT a Claude model name?",
			"choices": ["Haiku", "Sonnet", "Opus", "Limerick"],
			"answer": 3,
			"seconds": 20
		}
	]
}
```

`scripts/pack-schema.ts` sets these limits:

| Field | Rule |
| --- | --- |
| `id` | 1 to 40 characters. Lowercase letters, digits, and dashes only. |
| `title` | 1 to 80 characters. |
| `questions` | 1 to 50 questions. |
| `prompt` | 1 to 120 characters. |
| `choices` | 2 to 4 strings of 1 to 60 characters each. No two choices can match, ignoring case. |
| `answer` | The index of the correct choice. The first choice is `0`. |
| `seconds` | A whole number from 5 to 120. Defaults to 20. |

The schema rejects any other key. The length limits keep each prompt and choice readable on a phone and on the projector.

`packs/sample.json` is a complete example. Run `npm run packs:check` after every edit, and `npm run packs:load` to put the pack in Supabase. See [Setup and commands](setup.md#commands).
