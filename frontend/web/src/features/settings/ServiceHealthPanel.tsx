import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { IconAction } from "../../components/IconAction";
import { StatusRow } from "../../components/StatusRow";
import type { ServiceHealth, ServiceHealthItem } from "../../types/domain";

const GROUPS: ServiceHealthItem["group"][] = ["Application", "Infrastructure"];

function checkedAtLabel(value: string | null) {
  if (!value) return "";
  const time = new Date(value);
  return Number.isNaN(time.getTime())
    ? ""
    : `Checked at ${time.toLocaleTimeString()}`;
}

/**
 * Owner-only health of the platform pieces that have no integration row.
 * AI, Telegram and object storage report their live state on their integration row instead.
 */
export function ServiceHealthPanel({
  health,
  onCheck,
}: {
  health: ServiceHealth;
  onCheck: () => Promise<unknown>;
}) {
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    try {
      await onCheck();
    } finally {
      setChecking(false);
    }
  };
  const down = health.services.filter((item) => item.status === "down");
  return (
    <section className="card statuslist" aria-labelledby="service-health">
      <div className="sectionhead">
        <div>
          <h2 className="card-heading" id="service-health">
            Service health
          </h2>
          <p>
            Visible to project Owners only.{" "}
            {checking ? "Checking…" : checkedAtLabel(health.checkedAt)}
          </p>
        </div>
        <IconAction
          label="Check service health again"
          disabled={checking}
          onClick={() => void check()}
        >
          <RefreshCw size={18} />
        </IconAction>
      </div>
      {health.error ? (
        <div className="alert danger" role="status">
          {health.error}
        </div>
      ) : (
        <div
          className={"alert " + (down.length ? "warn" : "success")}
          role="status"
        >
          {down.length
            ? `${down.length} service(s) down: ${down.map((item) => item.name).join(", ")}.`
            : "All required services are up."}
        </div>
      )}
      {GROUPS.map((group) => {
        const items = health.services.filter((item) => item.group === group);
        if (!items.length) return null;
        return (
          <div className="statuslist-group" key={group}>
            <h3>{group}</h3>
            <ul className="statusrows">
              {items.map((item) => (
                <StatusRow
                  key={item.id}
                  name={item.name}
                  detail={item.detail}
                  status={item.status}
                  optional={item.optional}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
