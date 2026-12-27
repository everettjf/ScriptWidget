// Apple Health HRV is SDNN in milliseconds. Review Health access in app Settings.
// This package declares healthMetrics: ["hrvSDNN"]; no readings are saved.
// A missing sample can mean no records or data the user chose not to share.
const size = $getenv("widget-size");
const accessory = size.startsWith("accessory");
const compact = size === "systemSmall" || size === "small" || accessory;
const medium = size === "systemMedium" || size === "medium";
const wide = size === "systemExtraLarge" || size === "extraLarge";
const portrait = size === "systemExtraLargePortrait" || size === "extraLargePortrait";
const days = medium ? 7 : 14;
const dark = $device.isdarkmode();
const background = accessory ? "clear" : dark ? "#15262A" : "#F0F7F5";
const foreground = accessory ? "primary" : dark ? "#ECF8F3" : "#173D35";
const secondary = accessory ? "secondary" : dark ? "#A9C6BD" : "#517269";
const accent = "#2C9D7A";

let latest = null;
let trend = null;
let failed = false;
if ($health.isAvailable()) {
  try {
    latest = await $health.latestMeasurement({ metric: "hrvSDNN", lookbackDays: 31 });
    if (!compact) trend = await $health.dailyStatistics({ metric: "hrvSDNN", days });
  } catch {
    failed = true;
  }
}

const hasValue = latest?.hasSamples && Number.isFinite(latest.value);
const value = hasValue ? String(Math.round(latest.value)) : "—";
const sampledAt = hasValue
  ? new Date(latest.end).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  : "No shared samples";
const message = !$health.isAvailable()
  ? "Health unavailable on this device"
  : failed
    ? "Could not read Health data"
    : sampledAt;

// Empty days stay empty. Bar height describes variation within this period only.
const rows = trend?.items?.slice(-days) ?? [];
const values = rows.filter((row) => row.hasSamples && Number.isFinite(row.value));
const maximum = Math.max(1, ...values.map((row) => row.value));
const barHeight = medium ? 44 : wide ? 100 : 64;
const barWidth = wide ? 20 : portrait ? 14 : 12;
const strokeWidth = wide ? 16 : portrait ? 12 : 10;
const barSpacing = wide ? 8 : 5;
const Bars = () => (
  <hstack alignment="bottom" spacing={barSpacing} frame={`max,${barHeight}`}>
    {rows.map((row) => (
      <vstack frame={`${barWidth},${barHeight}`} spacing="0">
        <spacer />
        {row.hasSamples && Number.isFinite(row.value) && (
          <rect
            frame={`${strokeWidth},${Math.max(3, Math.round((row.value / maximum) * (barHeight - 4)))}`}
            color={accent}
            corner="3"
          />
        )}
      </vstack>
    ))}
  </hstack>
);

if (size === "accessoryInline") {
  $render(<text>{`HRV SDNN ${value} ms`}</text>);
} else if (size === "accessoryCircular") {
  $render(
    <vstack spacing="1">
      <icon systemName="heart" size="16" />
      <text font="caption" weight="bold">
        {value}
      </text>
      <text font="caption2">ms</text>
    </vstack>,
  );
} else if (size === "accessoryRectangular") {
  $render(
    <vstack alignment="leading" spacing="1">
      <text font="caption">HRV · SDNN</text>
      <text font="headline">{`${value} ms`}</text>
      <text font="caption2">{message}</text>
    </vstack>,
  );
} else if (medium) {
  $render(
    <hstack frame="max" padding="14" spacing="14" background={background}>
      <vstack alignment="leading" spacing="4">
        <text font="caption" color={secondary}>
          HRV · SDNN
        </text>
        <hstack alignment="bottom" spacing="3">
          <text font="title" weight="bold" color={foreground}>
            {value}
          </text>
          <text font="caption2" color={secondary}>
            ms
          </text>
        </hstack>
        <text font="caption2" color={secondary}>
          {message}
        </text>
      </vstack>
      <spacer />
      <vstack alignment="leading" spacing="5">
        <text font="caption2" color={secondary}>
          7-DAY TREND
        </text>
        {values.length > 0 ? (
          <Bars />
        ) : (
          <text font="caption2" color={secondary}>
            No shared samples
          </text>
        )}
        <text font="caption2" color={secondary}>
          Daily sample average
        </text>
      </vstack>
    </hstack>,
  );
} else if (wide) {
  $render(
    <hstack frame="max" padding="24" spacing="28" background={background}>
      <vstack alignment="leading" spacing="8">
        <text font="caption" color={secondary}>
          HRV · SDNN
        </text>
        <hstack alignment="bottom" spacing="5">
          <text font="largeTitle" weight="bold" color={foreground}>
            {value}
          </text>
          <text font="caption" color={secondary}>
            ms
          </text>
        </hstack>
        <text font="caption" color={secondary}>
          {message}
        </text>
        <spacer />
        <text font="caption2" color={secondary}>
          Read-only · Apple Health
        </text>
      </vstack>
      <spacer />
      <vstack alignment="leading" spacing="10">
        <text font="caption" color={secondary}>
          14-DAY TREND
        </text>
        {values.length > 0 ? (
          <Bars />
        ) : (
          <text font="caption" color={secondary}>
            No shared samples
          </text>
        )}
        <text font="caption2" color={secondary}>
          Daily sample averages · ms
        </text>
        <spacer />
      </vstack>
    </hstack>,
  );
} else {
  $render(
    <vstack frame="max" padding="14" spacing="6" alignment="leading" background={background}>
      <text font="caption" color={secondary}>
        HRV · SDNN
      </text>
      <hstack alignment="bottom" spacing="4">
        <text font="largeTitle" weight="bold" color={foreground}>
          {value}
        </text>
        <text font="caption" color={secondary}>
          ms
        </text>
      </hstack>
      <text font="caption2" color={secondary}>
        {message}
      </text>
      {!compact && rows.length > 0 && values.length > 0 && <Bars />}
      {!compact && (
        <text font="caption2" color={secondary}>
          {values.length > 0 ? `${days}-day sample averages` : "No shared samples for trend"}
        </text>
      )}
      {!compact && <spacer />}
      {!compact && (
        <text font="caption2" color={secondary}>
          Read-only · Apple Health
        </text>
      )}
    </vstack>,
  );
}
