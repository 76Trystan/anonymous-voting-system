import { formatCode, formatKey } from "./sessionKey";

// Quote every cell; prefix formula characters so spreadsheet apps don't execute option text
export const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const downloadCsv = (filename, rows) => {
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const downloadResultsCsv = (sessionKey, polls) => {
  const rows = [["Poll", "Question", "Status", "Option", "Votes", "Voters"]];
  polls.forEach((poll, i) => {
    poll.options.forEach((opt) => {
      rows.push([i + 1, poll.question, poll.status, opt, poll.votes?.[opt] || 0, poll.voterCount]);
    });
  });
  downloadCsv(`voting-results-${sessionKey}`, rows);
};

export const downloadCodesCsv = (sessionKey, codes) => {
  const rows = [["Session key", "Member code", "Used"]];
  codes.forEach(({ code, used }) => rows.push([formatKey(sessionKey), formatCode(code), used ? "yes" : "no"]));
  downloadCsv(`member-codes-${sessionKey}`, rows);
};
