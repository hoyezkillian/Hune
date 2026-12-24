// Sites très connus, pour repérer une adresse recopiée avec une faute (« githb.com »).
// Le premier domaine d'une ligne est le nom affiché ; les suivants sont aussi officiels.
// Les marques qui apparaissent dans les messages d'arnaque ont leur fiche détaillée dans scam.ts.
export const knownSites: string[][] = `
github.com
gitlab.com
stackoverflow.com
wikipedia.org wikimedia.org
linkedin.com lnkd.in
twitter.com x.com
tiktok.com
snapchat.com
pinterest.com pinterest.fr pin.it
reddit.com redd.it
telegram.org t.me
signal.org
skype.com
zoom.us
slack.com
notion.so notion.com
trello.com
dropbox.com
docusign.com docusign.net docusign.fr
wetransfer.com we.tl
canva.com
figma.com
adobe.com
openai.com chatgpt.com
claude.ai anthropic.com
mistral.ai
yahoo.com yahoo.fr
bing.com
duckduckgo.com
qwant.com
mozilla.org firefox.com
opera.com
wordpress.com wordpress.org
cloudflare.com
ovhcloud.com ovh.com
ionos.fr ionos.com
infomaniak.com
gandi.net
hostinger.com hostinger.fr
proton.me protonmail.com
nvidia.com
samsung.com
huawei.com
xiaomi.com mi.com
lenovo.com
logitech.com logitechg.com
corsair.com
playstation.com
nintendo.com nintendo.fr
ubisoft.com ubi.com
rockstargames.com
minecraft.net mojang.com
riotgames.com leagueoflegends.com
blizzard.com battle.net
ea.com
gog.com
instant-gaming.com
kinguin.net
humblebundle.com
curseforge.com
nexusmods.com
obsproject.com
streamlabs.com
streamelements.com
kick.com
dailymotion.com
vimeo.com
deezer.com
soundcloud.com
molotov.tv
disneyplus.com
primevideo.com
canalplus.com mycanal.fr
crunchyroll.com
allocine.fr
lemonde.fr
lefigaro.fr
leparisien.fr
liberation.fr
ouest-france.fr
20minutes.fr
francetvinfo.fr franceinfo.fr france.tv
radiofrance.fr
lequipe.fr
bfmtv.com
service-public.fr service-public.gouv.fr
pole-emploi.fr francetravail.fr
urssaf.fr
info-retraite.fr lassuranceretraite.fr
crous.fr etudiant.gouv.fr
parcoursup.fr parcoursup.gouv.fr
legifrance.gouv.fr
cybermalveillance.gouv.fr
sncf-connect.com sncf.com
ratp.fr
blablacar.fr blablacar.com
airfrance.fr airfrance.com
easyjet.com
ryanair.com
booking.com
airbnb.fr airbnb.com
abritel.fr
tripadvisor.fr tripadvisor.com
expedia.fr expedia.com
trainline.fr thetrainline.com
uber.com ubereats.com
deliveroo.fr deliveroo.com
justeat.fr just-eat.fr
fnac.com
darty.com
boulanger.com
cdiscount.com
ldlc.com
topachat.com
materiel.net
rueducommerce.fr
backmarket.fr backmarket.com
aliexpress.com
alibaba.com
shein.com
temu.com
zalando.fr zalando.com
ebay.fr ebay.com
etsy.com
wallapop.com
rakuten.com
showroomprive.com
veepee.fr
laredoute.fr
decathlon.fr decathlon.com
intersport.fr
go-sport.com
nike.com
adidas.fr adidas.com
sephora.fr sephora.com
ikea.com
leroymerlin.fr
castorama.fr
bricodepot.fr
manomano.fr
conforama.fr
carrefour.fr carrefour.com
auchan.fr
e.leclerc leclercdrive.fr
intermarche.com
lidl.fr lidl.com
monoprix.fr
picard.fr
seloger.com
pap.fr
bienici.com
lacentrale.fr
indeed.com indeed.fr
hellowork.com
welcometothejungle.com
malt.fr
engie.fr particuliers.engie.fr
totalenergies.fr totalenergies.com
veolia.fr veolia.com
enedis.fr
sosh.fr
red-by-sfr.fr
nrjmobile.fr
prixtel.com
fedex.com
colisprive.com colisprive.fr
gls-group.com gls-group.eu
relaiscolis.com
geodis.com
westernunion.com
moneygram.com
wise.com
lydia-app.com
paylib.fr
wero-wallet.eu
klarna.com
alma.eu getalma.eu
n26.com
fortuneo.fr
hellobank.fr
monabanq.com
lcl.fr
axa.fr axa.com
maif.fr
macif.fr
matmut.fr
groupama.fr
allianz.fr allianz.com
generali.fr
harmonie-mutuelle.fr
visa.fr visa.com
mastercard.com mastercard.fr
americanexpress.com
kraken.com
crypto.com
bitpanda.com
ledger.com
trustwallet.com
opensea.io
norton.com
avast.com
kaspersky.com kaspersky.fr
malwarebytes.com
bitdefender.com bitdefender.fr
mcafee.com
nordvpn.com
expressvpn.com
virustotal.com
speedtest.net
leetchi.com
helloasso.com
ulule.com
change.org
patreon.com
paysafecard.com
eneba.com
maps.google.com
mydigitalschool.com
root-me.org
tryhackme.com
hackthebox.com
openclassrooms.com
udemy.com
coursera.org
duolingo.com
`.trim().split('\n').map((line) => line.split(' '))
