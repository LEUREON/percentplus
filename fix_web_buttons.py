import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

# Replace PrimaryAction definition
bad_func = """function PrimaryAction({ href, title, bank }: { href: string; title: string; bank: string }) {
  return (
    <a
      aria-label={`Перейти на сайт ${bank} для вклада «${title}»`}
      className="ui-button button-primary deposit-details-primary-action"
      href={href}
      rel="nofollow noreferrer"
      target="_blank"
    >
      На сайт банка
      <SystemIcon name="chevronRight" size="xs" />
    </a>
  );
}"""

good_func = """function PrimaryActions({ links, fallbackUrl, title, bank }: { links?: { label: string; url: string; isPrimary?: boolean }[] | null; fallbackUrl: string; title: string; bank: string }) {
  if (links && links.length > 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', flex: 1 }}>
        {links.map((link, i) => (
          <a
            key={i}
            aria-label={`Перейти по ссылке «${link.label}» для вклада «${title}» в банк ${bank}`}
            className="ui-button button-primary deposit-details-primary-action"
            href={link.url}
            rel="nofollow noreferrer"
            target="_blank"
          >
            {link.label || "На сайт банка"}
            <SystemIcon name="chevronRight" size="xs" />
          </a>
        ))}
      </div>
    );
  }
  return (
    <a
      aria-label={`Перейти на сайт ${bank} для вклада «${title}»`}
      className="ui-button button-primary deposit-details-primary-action"
      href={fallbackUrl}
      rel="nofollow noreferrer"
      target="_blank"
    >
      На сайт банка
      <SystemIcon name="chevronRight" size="xs" />
    </a>
  );
}"""

content = content.replace(bad_func, good_func)

# Replace usage in desktop action
content = content.replace(
    '<PrimaryAction bank={item.bank.name} href={sourceUrl} title={item.product.name} />',
    '<PrimaryActions bank={item.bank.name} fallbackUrl={sourceUrl} links={item.offer.productLinks as any} title={item.product.name} />'
)

# Replace usage in small card
bad_small_card = """      <Button
        className="deposit-bank-link"
        href={item.offer.sourceUrl}
        rel="nofollow noreferrer"
        target="_blank"
        variant="secondary"
      >
        На сайт банка
      </Button>"""

good_small_card = """      {(() => {
        const links = (item.offer as any).productLinks || [];
        const primaryLink = links.find((l: any) => l.isPrimary) || links[0];
        if (primaryLink) {
          return (
            <Button
              className="deposit-bank-link"
              href={primaryLink.url}
              rel="nofollow noreferrer"
              target="_blank"
              variant="secondary"
            >
              {primaryLink.label || "На сайт банка"}
            </Button>
          );
        }
        return (
          <Button
            className="deposit-bank-link"
            href={item.offer.sourceUrl}
            rel="nofollow noreferrer"
            target="_blank"
            variant="secondary"
          >
            На сайт банка
          </Button>
        );
      })()}"""

content = content.replace(bad_small_card, good_small_card)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
