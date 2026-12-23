// Quote every cell; prefix formula characters so spreadsheet apps don't execute option text
export const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

export const downloadResultsCsv = (sessionKey, polls) => {
  const rows = [["Poll", "Question", "Status", "Option", "Votes", "Voters"]];
  polls.forEach((poll, i) => {
    poll.options.forEach((opt) => {
      rows.push([i + 1, poll.question, poll.status, opt, poll.votes?.[opt] || 0, poll.voterCount]);
    });
  });
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `voting-results-${sessionKey}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
