import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

bad_block = """function rateConditionLabel(band: PublicRateBand): string {
  if (band.conditionGroup?.trim()) return band.conditionGroup;"""

good_block = """function rateConditionLabel(band: PublicRateBand): string {
  if (band.conditionGroup?.trim()) return band.conditionGroup.split("|#|")[0];"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
