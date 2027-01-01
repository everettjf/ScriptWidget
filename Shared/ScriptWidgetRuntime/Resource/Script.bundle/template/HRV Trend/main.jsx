// Apple Health reports HRV as SDNN in milliseconds. Review access in Settings.
// Only the installed widget reads Health. Nothing is written to storage.
const size = $getenv("widget-size");
const accessory = size.startsWith("accessory");
const small = size === "systemSmall" || size === "small";
const medium = size === "systemMedium" || size === "medium";
const wide = size === "systemExtraLarge" || size === "extraLarge";
const portrait = size === "systemExtraLargePortrait" || size === "extraLargePortrait";
const ipad = wide || portrait;
const days = medium ? 7 : 14;
const dark = $device.isdarkmode();
const background = $gradient({
  type: "linear",
  colors: dark ? ["#272729", "#111113"] : ["#E1F5FF", "#FFFFFF", "#DBFBEA"],
  startPoint: "topLeading",
  endPoint: "bottomTrailing",
});
const ink = dark ? "#FFFFFF" : "#17181C";
const muted = dark ? "#D0D1D6" : "#51555F";
const accent = dark ? "#FF7882" : "#CE1741";
const card = dark ? "#333336" : "#FFFFFF";
const track = dark ? "#454548" : "#DFE9EB";
const red = dark ? "#FF5364" : "#FF284B";
const green = dark ? "#36ED8B" : "#09C974";
const blue = dark ? "#42B9FF" : "#098AFF";

const available = $health.isAvailable();
let latest = null;
let trend = null;
let failed = false;
if (available) {
  try {
    latest = await $health.latestMeasurement({ metric: "hrvSDNN", lookbackDays: 31 });
    if (!small && !accessory) trend = await $health.dailyStatistics({ metric: "hrvSDNN", days });
  } catch {
    failed = true;
  }
}

const readable = (row) => row?.hasSamples && Number.isFinite(row.value);
const value = readable(latest) ? String(Math.round(latest.value)) : "—";
const message = readable(latest)
  ? new Date(latest.end).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  : !available
    ? "Health unavailable"
    : failed
      ? "Health read failed"
      : "No shared samples";

// Each day counts once. Keep missing days in the chart but out of the math.
const rows = trend?.items?.slice(-days) ?? [];
const readings = (list) => list.filter(readable).map((row) => row.value);
const values = readings(rows);
const week = readings(rows.slice(-7));
const average = (numbers) =>
  numbers.length ? Math.round(numbers.reduce((sum, n) => sum + n, 0) / numbers.length) : "—";
const maximum = Math.max(1, ...values);
const dateLabel = (row) => row.date.slice(5).replace("-", "/");
// Compare daily averages, never a single measurement against a whole day.
const today = rows[rows.length - 1];
const yesterday = rows[rows.length - 2];
const change =
  readable(today) && readable(yesterday) ? Math.round(today.value - yesterday.value) : null;
const delta = change === null ? "—" : `${change > 0 ? "+" : ""}${change} ms`;

const Heading = () => (
  <hstack spacing="5">
    <icon systemName="heart.fill" size={ipad ? 19 : 14} color={red} />
    <text font={ipad ? "17" : "13"} weight="bold" color={ink}>
      HRV · SDNN
    </text>
  </hstack>
);
const Reading = () => (
  <hstack alignment="bottom" spacing="4">
    <text font={ipad ? "56" : small || medium ? "40" : "46"} weight="bold" color={accent}>
      {value}
    </text>
    <vstack spacing="0">
      <text font={ipad ? "20" : "15"} weight="semibold" color={accent}>
        ms
      </text>
      <rect frame="1,6" color="clear" />
    </vstack>
  </hstack>
);
const Summary = () => (
  <vstack alignment="leading" spacing={ipad ? 5 : 4}>
    <Heading />
    <Reading />
    <text font={ipad ? "14" : "11"} color={muted}>
      {message}
    </text>
  </vstack>
);

// Colors mark time periods. Red highlights today regardless of its value. A dash marks a gap.
const barHeight = medium ? 58 : wide ? 144 : portrait ? 112 : 76;
const barWidth = medium ? 13 : wide ? 19 : portrait ? 14 : 12;
const barColor = (i) => (i === rows.length - 1 ? red : i < rows.length / 2 ? blue : green);
const Chart = () => (
  <vstack spacing={wide ? 10 : 6}>
    <hstack spacing="0">
      <text font={ipad ? "16" : "12"} weight="semibold" color={ink}>{`${days}-day trend`}</text>
      <spacer />
      <text font={ipad ? "14" : "11"} color={muted}>
        {medium ? `Avg ${average(week)}` : "Daily averages · ms"}
      </text>
    </hstack>
    <hstack spacing="0" alignment="bottom">
      {rows.flatMap((row, i) => [
        ...(i ? [<spacer />] : []),
        <vstack frame={`${barWidth},${barHeight},bottom`} spacing="0">
          <rect
            frame={`${barWidth},${readable(row) ? Math.max(4, Math.round((row.value / maximum) * barHeight)) : 3}`}
            corner={barWidth / 2}
            color={readable(row) ? barColor(i) : muted}
          />
        </vstack>,
      ])}
    </hstack>
    <hstack spacing="0">
      <text font={ipad ? "13" : "10"} color={muted}>
        {dateLabel(rows[0])}
      </text>
      <spacer />
      {rows.length > 1 && (
        <text font={ipad ? "13" : "10"} color={muted}>
          {dateLabel(today)}
        </text>
      )}
    </hstack>
  </vstack>
);
const Stats = () => (
  <hstack spacing={ipad ? 8 : 5}>
    {[
      ["7d avg", average(week)],
      ["14d avg", average(values)],
      ["14d low", Math.round(Math.min(...values))],
      ["14d high", Math.round(Math.max(...values))],
    ].map(([label, n]) => (
      <hstack spacing="0" background={card} corner="13">
        <spacer />
        <vstack frame={`max,${ipad ? 68 : 56}`} spacing="3">
          <text font={ipad ? "13" : "11"} color={muted}>
            {label}
          </text>
          <text font={ipad ? "24" : "19"} weight="bold" color={ink}>
            {String(n)}
          </text>
        </vstack>
        <spacer />
      </hstack>
    ))}
  </hstack>
);
const Change = () => (
  <vstack alignment={wide ? "leading" : "trailing"} spacing="3">
    <text font={ipad ? "19" : "15"} color={ink} weight="bold">
      {delta}
    </text>
    <text font={ipad ? "13" : "11"} color={muted}>
      Today vs yesterday
    </text>
  </vstack>
);

// Portrait has room to read the exact daily numbers behind the bars.
const Week = () => (
  <vstack spacing="2">
    <hstack>
      <text font="16" weight="semibold" color={ink}>
        Last 7 days
      </text>
      <spacer />
      <text font="13" color={muted}>
        Daily avg · ms
      </text>
    </hstack>
    {rows
      .slice(-7)
      .reverse()
      .flatMap((row, i) => [
        <spacer />,
        <hstack spacing="10">
          <text frame="44,20,leading" font="14" color={muted}>
            {dateLabel(row)}
          </text>
          <hstack spacing="0" background={track} corner="4">
            {readable(row) && (
              <rect
                frame={`${Math.max(3, Math.round((row.value / maximum) * 178))},8`}
                corner="4"
                color={barColor(rows.length - 1 - i)}
              />
            )}
            <spacer />
          </hstack>
          <text frame="43,20,trailing" font="15" weight="semibold" color={ink}>
            {readable(row) ? String(Math.round(row.value)) : "—"}
          </text>
        </hstack>,
      ])}
  </vstack>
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
} else if (small || !values.length) {
  $render(
    <vstack frame="max" padding="12" spacing="10" background={background}>
      <Summary />
      {!small && (
        <text font="12" color={muted}>
          {readable(latest)
            ? failed
              ? "Trend unavailable"
              : `No readings in the last ${days} days`
            : "Review Health access in Settings"}
        </text>
      )}
    </vstack>,
  );
} else if (medium) {
  $render(
    <hstack frame="max" padding="14" spacing="18" background={background}>
      <Summary />
      <Chart />
    </hstack>,
  );
} else if (wide) {
  $render(
    <vstack frame="max" padding="24" spacing="8" background={background}>
      <hstack spacing="42">
        <vstack alignment="leading" spacing="20">
          <Summary />
          <Change />
        </vstack>
        <Chart />
      </hstack>
      <spacer />
      <Stats />
    </vstack>,
  );
} else {
  $render(
    <vstack
      frame="max"
      padding={portrait ? "18" : "16"}
      spacing={portrait ? 4 : 6}
      background={background}
    >
      <hstack spacing="0">
        <Summary />
        <spacer />
        <Change />
      </hstack>
      <spacer />
      <Chart />
      <spacer />
      <Stats />
      {portrait && <spacer />}
      {portrait && <Week />}
    </vstack>,
  );
}
