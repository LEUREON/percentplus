import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

bad_block = """function rateChoiceDescription(band: PublicRateBand): string {
  if (band.conditionGroup?.trim()) return band.conditionGroup;"""

good_block = """function rateChoiceDescription(band: PublicRateBand): string {
  if (band.rateKind === "custom" && band.conditionGroup) {
    const parts = band.conditionGroup.split("|#|");
    if (parts.length > 1) return parts[1];
    return "";
  }
  if (band.conditionGroup?.trim()) return band.conditionGroup;"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
