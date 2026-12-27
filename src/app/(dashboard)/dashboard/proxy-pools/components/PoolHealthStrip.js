"use client";

import PropTypes from "prop-types";
import { Panel } from "@/shared/components";

export default function PoolHealthStrip({ pools }) {
  const total = pools.length;
  const healthy = pools.filter((pool) => pool.testStatus === "active").length;
  const failed = pools.filter((pool) => pool.testStatus === "error").length;
  const untested = pools.filter((pool) => pool.testStatus !== "active" && pool.testStatus !== "error").length;
  const disabled = pools.filter((pool) => pool.isActive === false).length;
  const bound = pools.reduce((sum, pool) => sum + (Number(pool.boundConnectionCount) || 0), 0);

  const cells = [
    { label: "Pools", value: total },
    { label: "Healthy", value: healthy },
    { label: "Test failed", value: failed },
    { label: "Untested", value: untested },
    { label: "Disabled", value: disabled },
    { label: "Bound connections", value: bound },
  ];

  return (
    <Panel className="overflow-hidden">
      <dl className="m-0 grid grid-cols-2 gap-px bg-[var(--border-subtle)] sm:grid-cols-3 lg:grid-cols-6">
        {cells.map((cell) => (
          <div key={cell.label} className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] px-4 py-3">
            <dt className="text-micro uppercase text-[var(--text-muted)]">{cell.label}</dt>
            <dd className="data-text m-0 break-words text-[20px] leading-6 font-semibold text-[var(--text)] sm:text-[22px] sm:leading-7">{cell.value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

PoolHealthStrip.propTypes = {
  pools: PropTypes.array.isRequired,
};
