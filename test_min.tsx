function renderMin(hasOnline, hasBranch, onlineMin, branchMin) {
  const onlineMinimum = hasOnline ? onlineMin : "Недоступно";
  const branchMinimum = hasBranch ? branchMin : "Недоступно";
  return `Онлайн ${onlineMinimum}\nОтделение ${branchMinimum}`;
}
console.log(renderMin(true, false, "15 000 ₽", "15 000 ₽"));
