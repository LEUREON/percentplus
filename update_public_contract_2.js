const fs = require('fs');
const file = "/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/catalog.ts";
let content = fs.readFileSync(file, 'utf8');

const oldDetailsType = `export interface PublicDepositOfferDetails extends PublicDepositOfferListItem {
  offer: PublicDepositOfferListItem["offer"] & {
    presentation: DepositCardPresentation;
    rates: PublicRateBand[];
    sourceNeedsReview: boolean;
    sourceUrl: string;
  };`;

const newDetailsType = `export interface PublicDepositOfferDetails extends Omit<PublicDepositOfferListItem, "offer"> {
  offer: PublicDepositOfferListItem["offer"] & {
    presentation: DepositCardPresentation;
    rates: PublicRateBand[];
    sourceNeedsReview: boolean;
    sourceUrl: string;
  };`;

content = content.replace(oldDetailsType, newDetailsType);
fs.writeFileSync(file, content);
console.log("Updated PublicDepositOfferDetails");
