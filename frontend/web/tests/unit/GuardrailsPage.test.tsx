import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Guardrails } from "../../src/features/ai/GuardrailsPage";

const GUARDRAILS = {
  canManage: true,
  redactSecrets: true,
  redactPii: false,
  requireHumanReview: true,
  maxFindings: 40,
};

describe("Guardrails", () => {
  it("reports the server-configured guardrails without any controls", () => {
    render(<Guardrails settings={GUARDRAILS} governance={{}} />);

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Save guardrails/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("2/3")).toBeInTheDocument();
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(screen.queryByText(/Allow hosted AI/)).not.toBeInTheDocument();
  });

  it("shows only the providers the API returns and marks the one in use", async () => {
    render(
      <Guardrails
        settings={GUARDRAILS}
        governance={{
          aiInventory: {
            selected: "ollama",
            providers: [
              {
                id: "ollama",
                name: "Ollama (local)",
                model: "qwen2.5-coder:7b",
                configured: true,
              },
            ],
          },
        }}
      />,
    );
    await userEvent.click(screen.getByRole("tab", { name: "AI inventory" }));

    expect(screen.getByText("Ollama (local)")).toBeInTheDocument();
    expect(screen.getByText("In use")).toBeInTheDocument();
    expect(screen.queryByText(/Groq|Cloudflare|Demo/)).not.toBeInTheDocument();
  });
});
