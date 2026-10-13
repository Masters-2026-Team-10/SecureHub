import importlib.util
import io
import os
import unittest
from unittest.mock import patch

SCRIPT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../scripts/ai_pr_review.py"))
spec = importlib.util.spec_from_file_location("ai_pr_review", SCRIPT)
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)


class AiPrReviewTests(unittest.TestCase):
    def test_redact_for_prompt_strips_keys_and_tokens(self):
        text = "Authorization: Bearer ghp_abcdefghijklmnopqrstuvwxyz1234 api_key=sk-abcdefghijklmnopqrstuvwxyz"
        redacted = review.redact_for_prompt(text)
        self.assertNotIn("ghp_", redacted)
        self.assertNotIn("sk-", redacted)
        self.assertIn("[redacted]", redacted)

    def test_skip_diff_path_ignores_locks_env_and_binaries(self):
        self.assertTrue(review.skip_diff_path("frontend/web/package-lock.json"))
        self.assertTrue(review.skip_diff_path(".env"))
        self.assertTrue(review.skip_diff_path("docs/logo.png"))
        self.assertFalse(review.skip_diff_path("backend/services/scans/main.py"))

    def test_parse_authors_deduplicates_and_reads_coauthors(self):
        commits = [
            {
                "author": {"login": "bhaarathan"},
                "commit": {
                    "author": {"name": "Bhaarathan"},
                    "message": "Fix scans\n\nCo-Authored-By: Reviewer <reviewer@example.com>\n",
                },
            }
        ]
        self.assertEqual(
            review.parse_authors("bhaarathan", commits),
            ["bhaarathan", "Bhaarathan", "Reviewer"],
        )

    def test_select_provider_prefers_gemini_when_configured(self):
        provider, model, url = review.select_provider(
            {"GEMINI_API_KEY": "AIza-test", "GROQ_API_TOKEN": "gsk-test"}
        )
        self.assertEqual(provider, "gemini")
        self.assertEqual(model, "gemini-3.5-flash-lite")
        self.assertIn("generativelanguage.googleapis.com", url)

    def test_select_provider_prefers_openai_then_groq(self):
        provider, model, url = review.select_provider(
            {"OPENAI_API_KEY": "sk-test", "OPENAI_MODEL": "gpt-4o-mini"}
        )
        self.assertEqual(provider, "openai")
        self.assertEqual(model, "gpt-4o-mini")
        self.assertTrue(url.endswith("/v1"))
        provider, _, url = review.select_provider({"GROQ_API_KEY": "gsk-test"})
        self.assertEqual(provider, "groq")
        self.assertIn("groq.com", url)
        provider, _, url = review.select_provider({"GROQ_API_TOKEN": "gsk-token"})
        self.assertEqual(provider, "groq")

    def test_http_json_avoids_python_urllib_user_agent(self):
        captured = {}

        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return b'{"ok": true}'

        def urlopen(request, timeout=0):
            captured["ua"] = request.get_header("User-agent")
            return Response()

        with patch.object(review.urllib.request, "urlopen", urlopen):
            review.http_json("https://api.groq.com/openai/v1/chat/completions", method="POST", payload={"model": "x"})
        self.assertIn("SecureHub-PR-Review", captured["ua"])
        self.assertNotIn("Python-urllib", captured["ua"])

    def test_build_prompt_stays_within_groq_input_budget(self):
        prompt = review.build_prompt(
            {
                "title": "Large change",
                "files": [f"M path/file-{index}.py" for index in range(200)],
                "authors": ["bhaarathan"],
                "body": "body " * 5000,
                "diff": "\n".join(f"line {index}" for index in range(500)),
                "pr_author": "bhaarathan",
                "base_sha": "aaa",
                "head_sha": "bbb",
            }
        )
        self.assertLessEqual(len(prompt), review.MAX_PROMPT_CHARS)
        self.assertIn("truncated to 100 lines", prompt)
        self.assertIn("line 99", prompt)
        self.assertNotIn("line 100", prompt)

    def test_select_provider_skips_when_unconfigured(self):
        with self.assertRaises(review.ReviewSkip):
            review.select_provider({})

    def test_parse_model_output_reads_headings_and_json(self):
        markdown = """## Summary
Adds scan scheduling.

## Changes and dependencies
None

## Verification
CI still pending.

## Risk and rollback
Revert the branch.
"""
        parsed = review.parse_model_output(markdown)
        self.assertEqual(parsed["summary"], "Adds scan scheduling.")
        self.assertEqual(parsed["changes_and_dependencies"], "None")
        self.assertEqual(parsed["verification"], "CI still pending.")
        self.assertEqual(parsed["risks_and_rollback"], "Revert the branch.")

        as_json = review.parse_model_output(
            '{"summary":"JSON summary","changes_and_dependencies":"lockfile","verification":"unit tests","risks_and_rollback":"revert"}'
        )
        self.assertEqual(as_json["summary"], "JSON summary")
        self.assertEqual(as_json["changes_and_dependencies"], "lockfile")

    def test_render_comment_includes_required_sections_and_authors(self):
        comment = review.render_comment(
            {
                "summary": "Harden login.",
                "changes_and_dependencies": "None",
                "verification": "frontend lint pending in CI",
                "risks_and_rollback": "Revert the commit.",
            },
            ["bhaarathan"],
            {"provider": "groq", "model": "qwen/qwen3.8-27b", "head_sha": "abcdef1234567890"},
        )
        self.assertIn(review.COMMENT_MARKER, comment)
        self.assertIn("### Summary", comment)
        self.assertIn("### Changes and dependencies", comment)
        self.assertIn("### Verification", comment)
        self.assertIn("### Risks and rollback", comment)
        self.assertIn("### Authors", comment)
        self.assertIn("- bhaarathan", comment)
        self.assertIn("abcdef123456", comment)

    def test_review_pull_request_dry_run_keeps_git_authors(self):
        stdout = io.StringIO()
        with patch.object(review, "select_provider", return_value=("groq", "qwen/qwen3.8-27b", "https://api.groq.com/openai/v1")), patch.object(
            review,
            "collect_context",
            return_value={
                "repo": "org/SecureHub",
                "number": "12",
                "title": "Harden login",
                "body": "Adds session checks.",
                "pr_author": "bhaarathan",
                "authors": ["bhaarathan"],
                "base_sha": "aaa",
                "head_sha": "bbbcccddd",
                "files": ["M backend/services/authentication/main.py"],
                "diff": "diff --git a/backend/services/authentication/main.py",
                "html_url": "https://github.com/org/SecureHub/pull/12",
            },
        ), patch.object(
            review,
            "chat_completion",
            return_value="## Summary\nSession hardening.\n\n## Changes and dependencies\nNone\n\n## Verification\nUnit tests in CI.\n\n## Risks and rollback\nRevert the PR.",
        ), patch.object(review.sys, "stdout", stdout):
            url = review.review_pull_request({"PR_REVIEW_DRY_RUN": "1", "GROQ_API_KEY": "gsk-test"})
        output = stdout.getvalue()
        self.assertEqual(url, "")
        self.assertIn("### Authors", output)
        self.assertIn("- bhaarathan", output)
        self.assertIn("Session hardening.", output)
        self.assertIn(review.COMMENT_MARKER, output)


if __name__ == "__main__":
    unittest.main()
