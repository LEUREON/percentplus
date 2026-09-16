import urllib.request
import json

req = urllib.request.Request('http://127.0.0.1:3000/api/open/deposits?amount=500000', method='GET')
try:
    with urllib.request.urlopen(req) as response:
        data = json.loads(response.read().decode())
        for offer in data['data']['items']:
            if offer['bank']['name'] == 'Банк ВТБ':
                print(f"VTB Offer: {offer['product']['name']}")
                print(f"Capitalization included: {offer['offer']['includeCapitalizationInRate']}")
                print(f"Nominal Rate: {offer['offer']['matchedRate']}")
                print(f"Effective Rate: {offer['offer']['effectiveRate']}")
                print(f"Capitalization Available: {offer['offer']['capitalizationAvailable']}")
                print(f"Payment Frequency: {offer['offer']['interestPaymentFrequency']}")
                print(f"Rates: {len(offer['offer']['rates'])}")
                print("---")
except Exception as e:
    print(e)
