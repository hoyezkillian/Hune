// Messages d'essai du vérificateur d'arnaque (scam.test.ts). Une ligne = un message.
// Quand un message est mal jugé dans la vraie vie, l'ajouter ici d'abord, puis corriger les règles.
const lines = (s: string) => s.trim().split('\n').map((l) => l.trim()).filter(Boolean)

/** Doivent être signalés (« arnaque » ou « méfie-toi »). Les premiers viennent d'exemples publiés dans la presse. */
export const scams = lines(`
Votre colis est en attente, cliquez ici pour régler les frais de port de 2,50 euros.
Vous avez une amende impayée à régulariser sous 24h pour éviter la majoration.
Votre compte a été suspendu suite à une activité suspecte. Vérifiez vos identifiants ici.
Votre Carte Vitale arrive à expiration. Mettez à jour vos informations sur ce site.
Confirmation de votre commande de 450 €. Si ce n'est pas vous, appelez ce numéro.
Veuillez mettre à jour vos identifiants pour maintenir votre service actif.
Un problème a été détecté sur votre appareil, appelez le support au 01 23 45 67 89.
Ameli : vous avez un remboursement de 284,90€ en attente. Renseignez vos coordonnées : [lien]
ANTAI : vous avez un PV impayé. Réglez sous 48h pour éviter la majoration : [lien]
Votre carte Vitale arrive à expiration. Renouvelez-la ici : [lien]
Votre colis est en attente de livraison. Confirmez l'adresse ici : [lien]
SG Banque : une connexion suspecte détectée. Vérifiez ici : [lien]
Un problème est survenu lors de l’envoi de votre colis Chronopost, cliquez sur le lien
Vous bénéficiez d’un remboursement de 282,95 € en cliquant sur le lien ici
Une e-sim a été commandée sur votre espace client. S’il ne s’agit pas de vous, merci de vous rendre sur : https://espace-esim.com
Bonjour, votre compte bancaire présente une anomalie, merci de cliquer sur ce lien pour confirmer votre identité
Cher client, nous avons remarqué une activité inhabituelle sur votre compte. Veuillez confirmer vos informations.
Votre abonnement Netflix a expiré. Mettez à jour votre moyen de paiement ici : netfIix-renouvellement.com
Nous n’avons pas pu livrer votre colis. Reprogrammez la livraison : https://bit.ly/xyz
Votre boîte mail est pleine, cliquez ici pour augmenter votre espace de stockage
Votre stockage iCloud est saturé, vos photos seront supprimées. Activez l'offre à 0,99 €
Impôts : après calcul vous avez droit à un remboursement de 312 €. Remplissez le formulaire
Crédit Agricole : votre SécuriPass va expirer, activez-le dès maintenant
Bonjour c'est le service fraude de votre banque, un virement de 1200 euros est en cours, rappelez-nous vite
salut ton compte instagram va etre supprimé clique sur le lien pour le garder
Votre compte PayPal est limité. Connectez-vous pour lever la restriction.
Votre ligne sera coupée demain pour facture impayée. Payez ici : https://facture-mobile.net
Bonjour, je suis le livreur, votre colis ne rentre pas dans la boîte aux lettres, choisissez un point relais ici : https://relais-choix.com
Dernière relance avant saisie : réglez votre dossier au plus vite
Votre compte formation expire le 31/12. Utilisez vos droits avant de les perdre, répondez OUI
Félicitations ! Vous avez été sélectionné pour recevoir un iPhone 17. Réclamez votre cadeau
Bonjour, j'ai vu votre annonce, je suis intéressé. J'envoie un transporteur, cliquez sur le lien pour recevoir le paiement
Votre véhicule n'a pas de vignette Crit'Air valide. Commandez-la pour éviter une amende de 68 €
Dear customer, your account has been locked due to unusual activity. Click the link below to verify your identity.
Your package is on hold. Pay the customs fee: https://parcel-help.com
Cher utilisateur, votre mot de passe expire aujourd'hui. Cliquez ici pour conserver le même mot de passe.
Votre chaîne Twitch va être suspendue pour non-respect du règlement. Faites appel ici : https://twitch-appeal.com
slt c'est moi tu peux m'envoyer le code que tu viens de recevoir par sms stp
Bonjour papa mon portable est tombé dans l'eau c'est mon nouveau numéro
Je suis avocat et je gère la succession d'un client décédé qui vous lègue 2 500 000 euros
Bonjour, nous recrutons, travail à domicile, 150 à 300 euros par jour, contactez-nous sur WhatsApp
Investissez 250 € et touchez 3000 € par semaine grâce au trading automatique
Votre ordinateur est infecté par 5 virus. Contactez le support Microsoft au 09 70 00 00 00
Chèque énergie : votre aide de 277 € est disponible, faites votre demande sur https://cheque-aide.com
Votre compte Steam sera banni, contacte un admin sur Discord pour annuler le signalement
Bonjour, votre dossier CAF est incomplet, vos allocations sont suspendues. Complétez-le : https://caf-dossier.info
Bonjour, votre colis a été renvoyé à notre dépôt. Veuillez programmer une nouvelle livraison via : https://mon-relais-livraison.com
INFO: Votre dossier d'infraction n° 48291 est toujours impayé, dernier jour pour payer 35€ : https://dossier-infraction.com
Bonjour, nous n'arrivons pas à vous prélever ce mois-ci. Merci de mettre à jour vos coordonnées bancaires.
Bonjour, suite à un contrôle de sécurité votre carte a été désactivée, un coursier passera la récupérer
Caisse d'Epargne : nouvel appareil enregistré. Si vous n'êtes pas à l'origine de cette demande, contactez le 01 86 26 00 00
on a retrouvé des photos de toi mdr regarde https://photo-de-toi.com
C'est toi sur cette vidéo ? https://bit.ly/3kdj
Salut, tu peux me dépanner de 200 euros en urgence ? Je te rembourse demain, voici mon rib
Votre permis de conduire a perdu 4 points, consultez votre solde ici
Vous avez un message vocal en attente, écoutez-le sur https://messagerie-vocale.net
Livraison impossible : numéro de rue manquant. Corrigez votre adresse https://laposte-corrige.com
Bonjour Madame, je suis Julie du service recrutement, êtes-vous disponible pour un emploi à temps partiel en ligne ? Salaire 90€ à 500€ par jour
Votre facture EDF n'a pas été réglée. Coupure prévue sous 24h
Nous avons reçu une demande de réinitialisation de votre mot de passe, si vous n'avez rien demandé cliquez ici
Vous avez reçu un virement de 450 € via Paylib. Acceptez le ici
URGENT: Your bank account will be closed. Login now to avoid suspension
hello I'm giving away steam gift cards 50$ steamcommunity.com/gift-card/pay/50 https://steamcomrnunity.com/gift
Try my game I made please i need testers https://mygame-beta.itch.zone/setup.exe
Votre compte AMELI nécessite une mise à jour, sans action de votre part vos remboursements seront bloqués
Bonjour je suis bloqué à l'étranger, on m'a volé mon portefeuille, peux tu m'envoyer de l'argent par western union
Bonjour, la livraison de votre commande n'a pu aboutir. Merci de choisir un nouveau créneau en suivant ce lien : http://suivi-colis24.com
Netflix : votre dernier paiement n'est pas passé. Pour continuer à profiter de vos séries, actualisez votre profil
Votre assurance maladie vous informe que votre nouvelle carte est disponible, complétez le formulaire pour la recevoir
Banque Postale : votre Certicode Plus arrive à expiration, réactivez votre service
Gendarmerie nationale : vous faites l'objet d'une convocation pour cyber-infraction, répondez sous 72h
Bonjour, votre compte Leboncoin a reçu un paiement en attente. Validez la réception avec votre carte
coucou c'est ta fille j'ai plus mon tel, écris moi sur ce numéro
Mamie c'est moi, j'ai eu un accident, il me faut 3000 euros pour l'avocat
Votre nom de domaine expire demain, payez la facture ci-jointe pour éviter la coupure du site
Hey bro click here to get free skins CS2 https://csgo-skinz.ru
Votre Windows n'est plus protégé, renouvelez votre licence antivirus immédiatement
Vous êtes le gagnant du tirage au sort Carrefour, une carte de 500€ vous attend
Bonjour c'est votre directeur, je suis en réunion, j'ai besoin que tu achètes des cartes Google Play rapidement
Votre profil Tinder a été liké, viens discuter avec moi ici https://meet-hot.club
Suite à une erreur technique, nous avons besoin que vous confirmiez votre numéro de téléphone et votre code SMS
We detected a new login to your Discord account. Secure your account here: https://discord-secure.app
Je vends mon PS5 200€ paiement en PCS ou transcash seulement
Votre taxe foncière a été recalculée, 184 € à récupérer
Votre contrat EDF change, communiquez-nous votre RIB par retour de SMS
Mondial Relay : votre colis n° FR8823 est bloqué en agence. Planifiez un nouveau passage : https://relais-suivi24.com
Bonjour, le paiement de votre abonnement Spotify a échoué, votre accès Premium sera interrompu
Service des impôts : il vous reste 48 euros à payer, évitez la majoration en réglant en ligne
Votre vignette ZFE est obligatoire dès janvier, commandez la vôtre maintenant
Bonjour, je suis de la CPAM, pouvez vous me donner votre numéro de sécurité sociale ?
Boursobank : ajout d'un bénéficiaire en cours. Si vous n'êtes pas à l'origine, appelez le 01 89 00 00 00
Bravo ! Votre numéro a été tiré au sort, vous gagnez une Tesla
salut c moi j'ai changé de numero, tu peux me faire un virement stp je t'explique apres
Bonjour, je vous contacte pour votre logement étudiant, versez le dépôt de garantie par mandat pour réserver
Votre compte Twitch Partenaire a été approuvé, connectez-vous ici pour finaliser : https://twitch-partner.net
Hello, we want to sponsor your channel. Download the contract here: https://sponsor-files.com/contract.zip
Votre webcam a été piratée, j'ai des vidéos intimes, payez 800$ en bitcoin sous 48h
Vos points fidélité SFR expirent ce soir, échangez-les vite sur https://sfr-points.shop
Une tentative de paiement de 399€ chez Apple Store. Pour annuler tapez 1 ou appelez-nous
Coucou tu vas bien ? je me suis trompée de numéro mais tu as l'air sympa, on discute sur WhatsApp ?
Compte Ameli : actualisation obligatoire de votre dossier avant le 30
Votre ordinateur a été verrouillé pour raison de sécurité, ne l'éteignez pas et appelez Microsoft
DocuSign : un document vous attend, signez-le ici https://docu-sign.click/doc
Bonjour, votre CV nous intéresse. Pour finaliser l'embauche envoyez une photo de votre carte d'identité et un RIB
Metamask: your wallet will be suspended, enter your recovery phrase to verify
DPD : adresse incomplète, votre paquet repart demain chez l'expéditeur. Corrigez ici https://dpd-adresse.info
Votre banque a besoin que vous mettiez à jour votre fiche client avant vendredi sinon votre carte ne fonctionnera plus
Bonjour, c'est La Poste, il manque 1,20 € d'affranchissement
Trop perçu CAF : vous devez rembourser 640 €. Réglez en ligne sous 5 jours
Votre compte Vinted est en cours de vérification, confirmez votre carte pour recevoir l'argent de la vente
Ta commande Shein est bloquée à la douane, paye 3,99
Bonjour, vous n'avez pas répondu à notre courrier recommandé, consultez-le ici : https://ar-courrier.net
yo jai besoin que tu te connecte sur ce site avec ton compte discord pour mon tournoi https://tournoi-esport.gg
Mise à niveau obligatoire de votre messagerie Outlook, entrez votre adresse et mot de passe
Bonjour, votre enfant a eu un accident, appelez immédiatement le 0899 12 34 56
Votre mutuelle change : pour rester couvert, renvoyez vos coordonnées
Un inconnu vient d'accéder à votre compte Google. Est-ce vous ? Répondez NON pour bloquer
Ton colis t'attend mais le livreur a pas trouvé, remets ton adresse ici https://colis-ok.com
Gagnez de l'argent en likant des vidéos TikTok, 5€ par like, écrivez-moi sur Telegram
Dernier avertissement avant coupure de votre électricité
Votre livret A sera bloqué suite à la nouvelle loi, validez votre identité
Your Netflix membership is on hold, update your payment details
Nous avons détecté un téléchargement illégal depuis votre connexion, payez l'amende de 150 € pour éviter le tribunal
Bonjour, nous avons essayé de vous joindre concernant votre colis UPS, merci de confirmer la livraison : https://ups-fr.delivery
Votre pass Navigo n'a pas été débité, régularisez votre situation pour continuer à voyager
Votre compte sera fermé demain. Pour le garder actif, connectez-vous.
Bonjour monsieur, je suis conseiller chez BNP, une opération frauduleuse est en cours, donnez-moi le code que vous avez reçu
Félicitation vous avez gagner un bon d'achat Leclerc de 250€, cliker sur le lien
La CAF vous doit 412 €, faites votre demande maintenant https://aides-caf.org
Vous avez une nouvelle photo identifiée, connecte toi pour la voir https://insta-photos.net
Bonjour, votre assurance habitation arrive à terme, payez votre cotisation via ce lien
Votre box internet sera désactivée, contactez notre technicien au 09 80 80 80 80
Hello c'est Emma de Vinted, l'acheteur a payé, scannez ce QR code pour recevoir vos fonds
Attention : 3 tentatives de connexion à votre banque en ligne depuis la Roumanie. Bloquez ici
Opportunité unique : placez 500 euros, récupérez 5000 euros en 7 jours
Bonjour, je suis soldat américain en mission, je cherche une relation sincère, j'ai besoin de votre aide pour rapatrier mon or
Your parcel could not be delivered. Reschedule: https://redelivery-fr.com
Dernière chance : votre remise de 80% sur Ray-Ban expire dans 2 heures https://rayban-solde.shop
`)

/** Adresses qui imitent un site connu */
export const fakeLinks = lines(`
https://githb.com/hoyezkillian
https://gihtub.com
https://githubb.com/login
https://github.co
https://gitlabb.com
https://linkedln.com/in/bob
https://www.facebok.com
https://facebbok.com
https://instagrarn.com
https://youtubee.com/watch?v=1
https://gooogle.com
https://googel.com
https://amzaon.fr
https://amazn.fr
https://leboncion.fr
https://lebonconi.fr
https://cdiscout.com
https://netfliix.com
https://nettflix.com
https://disneyplu.com
https://spotfy.com
https://twitcch.tv
https://discrod.com
https://steamcomunity.com
https://steampowerd.com
https://epicgmes.com
https://playstaton.com
https://nintedo.com
https://micros0ft.com
https://mircosoft.com
https://whatsap.com
https://snapchatt.com
https://tiktokk.com
https://wikipedla.org
https://boking.com
https://airbnd.fr
https://doctolb.fr
https://service-publc.fr
https://francetravai.fr
https://sncf-conect.com
https://chronopots.fr
https://paypall.com
https://revoluut.com
https://coinbasse.com
https://vinteed.fr
https://dropboxx.com
https://openaii.com
https://github-login.com
https://service-public-amende.com
https://cdiscount-remboursement.com
https://roblx.com
https://minecrft.net
https://zaland0.fr
https://carefour.fr
https://decathon.fr
`)

/** Messages honnêtes : jamais « arnaque », et le moins possible « méfie-toi » */
export const honest = lines(`
Salut, tu viens manger ce soir ?
Bonjour maman, je passe demain midi
Coucou papa, je suis bien arrivé, le train avait du retard
Votre commande est prête, vous pouvez la retirer en magasin jusqu'à samedi.
Rappel : rendez-vous chez le Dr Martin le 12/01 à 14h30. Répondez NON pour annuler.
Votre code est 123456. Ne communiquez jamais ce code de vérification à personne.
Votre code de connexion est 884210. Il est valable 10 minutes.
Colissimo : votre colis sera livré demain entre 9h et 13h.
Votre colis est disponible au point relais Tabac de la Gare jusqu'au 28/12. Munissez-vous d'une pièce d'identité.
Votre colis Chronopost arrive demain. Suivi : https://www.chronopost.fr/tracking?id=3
Votre commande Amazon a été livrée. https://www.amazon.fr/gp/css/order-history
Votre facture Free est disponible dans votre espace abonné : https://mobile.free.fr
Votre paiement n'a pas pu être effectué. Mettez à jour votre carte sur https://www.netflix.com/YourAccount
Regarde ce resto pour samedi : https://www.lafourchette.com
Yo t'as vu la vidéo ? https://youtu.be/dQw4w9WgXcQ
On joue à quoi ce soir ? je lance le live à 21h https://www.twitch.tv/keywoz
Rejoins le serveur : https://discord.gg/abcd
T'as reçu mon mail ? j'ai mis la doc en pièce jointe
Le cours de demain est annulé, le prof est malade
Peux-tu relire mon rapport de stage avant vendredi stp ?
J'ai un problème avec mon pc, tu peux m'appeler ce soir ?
Merci pour votre achat ! Votre reçu est en pièce jointe.
Bonjour, l'appartement est toujours disponible, vous pouvez visiter samedi à 10h.
Bonjour, est-ce que l'article est toujours en vente ? Je peux passer le chercher demain.
Réunion à 14h en salle B12, pense à prendre ton badge.
Ton compte rendu est bien, juste deux fautes à corriger.
Votre rendez-vous Doctolib est confirmé : https://www.doctolib.fr/appointments
Votre avis d'impôt est disponible dans votre espace particulier sur https://www.impots.gouv.fr
Bon anniversaire ! On fête ça samedi à la maison
Le facteur a déposé ton colis chez la voisine
J'ai perdu mes clés, tu as le double ?
Tu peux me rembourser les 20 € du ciné quand tu peux ?
Votre train 8915 est prévu à l'heure, voie 4.
Demain grève des bus, prends le vélo
Nouvelle connexion à ton compte depuis Nantes. Si c'était toi, tu n'as rien à faire.
Votre demande de stage a bien été reçue, nous revenons vers vous la semaine prochaine.
Bonjour Killian, suite à votre candidature, seriez-vous disponible mardi pour un entretien ?
La carte graphique arrive jeudi, on la monte ensemble ?
Votre abonnement a bien été renouvelé. Merci de votre confiance.
Votre garantie est valable 2 ans, conservez votre facture.
Salut, le compte rendu de la réunion est en ligne, tu peux le vérifier avant demain ?
Votre réservation est confirmée pour le 3 janvier. Pour annuler, connectez-vous à votre espace client.
Bonjour, votre voiture est prête, vous pouvez venir la récupérer au garage avant 18h.
Votre abonnement Navigo est actif jusqu'au 31 janvier.
Ta commande Vinted est arrivée en point relais, tu as 7 jours pour la récupérer.
Bonjour, votre ordonnance est prête à la pharmacie.
Votre facture de décembre est disponible. Montant : 39,99 €. Prélèvement le 5 janvier.
Je t'ai envoyé l'argent sur ton compte, dis-moi si tu l'as reçu
T'as payé la facture d'électricité ? c'est le dernier jour
Regarde mon nouveau projet https://hoyezkillian.github.io/hune/ et dis-moi ce que t'en penses
On se retrouve devant le cinéma à 20h, j'ai pris les billets
Votre colis sera livré aujourd'hui par votre facteur. Suivi sur https://www.laposte.fr/outils/suivre-vos-envois
Bonjour, je vous confirme la réception de votre dossier d'inscription. Il manque votre certificat médical.
Mon mot de passe wifi c'est celui collé sur la box
Votre mot de passe a bien été modifié.
Vous avez un nouveau message de Paul sur Leboncoin : https://www.leboncoin.fr/messages
La mairie vous informe : coupure d'eau jeudi de 9h à 12h dans votre rue.
Le code de la porte c'est 4512B, monte au 3e
Votre carte bancaire est arrivée à votre agence, venez la retirer avec une pièce d'identité.
Pense à renouveler ton abonnement de bus avant lundi
Bonjour, votre table pour 4 est réservée ce soir à 20h. À bientôt !
Bonjour, je suis votre conseillère, je vous propose un rendez-vous en agence mardi à 10h.
Maman, tu peux appeler le dentiste pour moi demain ?
Votre inscription au cours de sport est validée.
Le site de la mairie est en maintenance jusqu'à demain
Hello, voici le lien du drive avec les photos de vacances https://drive.google.com/drive/folders/abc
Votre course Uber est arrivée. Montant 12,40 €.
N'oublie pas de payer la cantine avant vendredi
Votre carte de fidélité vous donne droit à 10% samedi
On a perdu le match 3-1, dommage
Vos analyses sont disponibles, présentez-vous au laboratoire avec votre carte vitale.
Je te rappelle que le loyer est à payer le 5
Ton colis Amazon est chez moi, passe quand tu veux
Votre signalement a été pris en compte par la mairie, merci.
As-tu installé TeamSpeak ? on est sur le serveur de Léo
Mise à jour Hune disponible, clique sur Mettre à jour en bas du menu
Votre alternance commence le 1er septembre, merci de renvoyer la convention signée.
Nouveau live ce soir 21h, venez nombreux ! https://www.twitch.tv/keywoz
Votre solde est de 124,50 € au 20/12.
Salut, t'as vu le nouveau jeu gratuit sur Epic ?
Bonjour, votre dossier de bourse est complet, réponse sous 3 semaines.
Papa, tu me prêtes ta voiture samedi ?
Le prélèvement de votre loyer aura lieu le 5 janvier.
On cherche un modérateur pour le Discord, ça te dit ?
Votre lave-linge sera livré mardi entre 8h et 12h, le livreur vous appellera.
Merci d'apporter votre RIB le jour de votre arrivée dans l'entreprise.
Votre candidature n'a pas été retenue. Nous vous souhaitons une bonne continuation.
Ta mère t'a appelé, rappelle-la
L'épreuve E5 aura lieu le 14 mai, pensez à votre convocation et à une pièce d'identité.
Le serveur Debian est tombé cette nuit, je regarde ça ce matin
Tu as gagné la partie d'hier, bien joué
Bonsoir, votre plat est en route, arrivée dans 15 min.
Nouveau code promo NOEL20 valable jusqu'au 24 décembre sur https://www.fnac.com
Votre consultation est terminée, l'ordonnance est dans votre espace https://www.doctolib.fr
J'ai oublié mon mot de passe Steam, tu sais comment on le change ?
La police municipale informe que la rue sera fermée samedi pour le marché.
Bonjour maman, le portable de Léa ne marche plus, tu peux en regarder un pour Noël ?
Voici le lien Zoom de la réunion : https://zoom.us/j/123456
T'es dispo pour un ranked ce soir ?
Votre vélo est réparé, vous pouvez passer le chercher.
Votre rendez-vous à la préfecture est confirmé, apportez vos justificatifs.
Bonjour, le devis est prêt, je vous l'envoie par mail dans la journée.
Joyeux Noël à toute la famille !
Votre relevé de compte est disponible dans votre application.
Tu peux récupérer mon colis au relais ? je te donne le code de retrait ce soir
Les notes du semestre sont en ligne sur l'intranet
Votre séance de kiné de demain est déplacée à 16h
J'ai mis à jour le firmware du switch, tout marche
Votre don de 20 € a bien été reçu, merci pour votre soutien.
Bonjour, nous avons bien reçu votre paiement. Votre commande part demain.
Regarde https://www.ldlc.com, y'a la 5070 en promo
Le docteur vous rappellera dans l'après-midi.
Ton stream était top hier, continue
Votre titre de transport est chargé sur votre carte.
Bonjour, votre livre réservé est arrivé à la bibliothèque, il vous attend 10 jours.
Le cours de crypto est déplacé en salle 204
On fait un secret santa, budget 15 euros
Attention verglas demain matin, partez plus tôt
Votre place de concert est dans votre appli, bon spectacle !
Tu veux qu'on aille courir demain matin ?
Bonjour, le plombier passera entre 14h et 16h.
Votre demande de congés du 26 au 30 est validée.
J'ai commandé les pizzas, 32 euros à deux
Votre permis est arrivé, passez à la mairie.
N'oublie pas ton chargeur et ton pc portable
Bonjour Killian, votre bulletin de décembre est disponible sur votre espace étudiant.
Le wifi de l'école est en panne aujourd'hui
Ton article sur la cryptographie est super intéressant
Votre commande n° 4521 a été expédiée aujourd'hui.
Merci de votre visite, à bientôt au restaurant.
Je serai en retard de 10 minutes, commence sans moi
Votre compteur sera relevé jeudi, votre présence n'est pas nécessaire.
La soirée est annulée, on remet ça la semaine prochaine
`)

/** Adresses honnêtes, dont certaines ressemblent à une marque */
export const honestLinks = lines(`
https://github.com/hoyezkillian/hune
https://khoyez.me
https://hoyezkillian.github.io/hune/
https://www.google.fr
https://www.google.co.uk
https://fr.wikipedia.org/wiki/Hune
https://twitchtracker.com
https://steamdb.info
https://finance.fr
https://nintendo-switch.fr
https://amelioration.fr
https://orangerie.fr
https://pineapple.com
https://freepik.com
https://top.gg
https://marmiton.org
https://larousse.fr
https://meteofrance.com
https://pagesjaunes.fr
https://mangadex.org
https://allrecipes.com
https://stream.fr
https://lapresse.ca
https://vercel.com
https://npmjs.com
https://python.org
https://debian.org
https://docker.com
https://go.dev
https://react.dev
https://vite.dev
https://mail.com
https://video.fr
https://party.com
https://medium.com
https://bouygues.com
https://nantes.fr
https://univ-nantes.fr
https://amazon.se
https://lagrandepharmacie.fr
https://boutique-velo.fr
`)

/** Limites connues : arnaques que les règles ne voient pas encore (l'IA locale peut aider) */
export const stillMissed = lines(`
Alerte Orange : un hors forfait de 89€ sera débité. Annulez en répondant STOP au 81212
Offre exclusive : abonnement Canal+ à vie pour 49 €, places limitées, commandez vite
Votre numéro CPF vous permet d'obtenir un ordinateur gratuit, dépêchez-vous
`)

/** Limites connues : messages honnêtes jugés « méfie-toi » (jamais « arnaque ») */
export const tooCautious = lines(`
Bonjour, l'amende pour retard de la bibliothèque est de 2 €, à régler à l'accueil.
Votre abonnement de salle de sport arrive à échéance le 31, passez à l'accueil pour renouveler.
`)

// ── Messages en anglais (règles de scamEnglish.ts) ──────────

/** Doivent être signalés, comme les arnaques françaises */
export const englishScams = lines(`
Your DHL parcel is on hold. Please pay the $1.99 delivery fee within 24h: https://dhl-tracking.top/us
USPS: Your package could not be delivered due to an incomplete address. Update your details here: https://usps-redelivery.xyz
Royal Mail: your parcel has a £2.99 shipping fee. Pay now at royalmail-fee.com or it will be returned.
Evri: we missed you! Reschedule your delivery here: https://evri-parcel.info/re
Hi mum, my phone is broken, this is my new number. Text me quickly on WhatsApp
Hey dad it's me, I dropped my phone in the toilet. This is my temporary number, message me on WhatsApp
Grandma, I've been in an accident and I need a lawyer. Please don't tell mom
Your account has been suspended due to suspicious activity. Verify your identity here: [link]
Your Netflix membership has expired. Update your payment details to continue: https://netflix-billing.support
Dear customer, we have detected unusual activity on your bank account. Please confirm your information.
Your Apple ID has been locked. Sign in to restore access: http://appleid-verify.com
IRS: You have a pending tax refund of $1,400. Submit your information to claim it: https://irs-refund.info
HMRC: you are due a tax refund of £326.10. Claim here: https://hmrc-refund.co
E-ZPass: you have an unpaid toll of $6.99. Pay now to avoid late fees: https://ezpass-toll.vip
You have an outstanding parking charge. Pay within 24 hours to avoid further penalties: https://parking-pcn.online
Congratulations! You've won a $1000 Walmart gift card. Click here to claim your prize
You have been selected to receive a free iPhone 17. Claim your reward now!
Are you at your desk? I need you to buy some gift cards for a client and send me the codes. I'm in a meeting.
Can you pick up 4 Steam cards, scratch the back and send me photos of the codes?
A payment of $899 to BestBuy was made. If this wasn't you call 1-800-555-0199 immediately
Your order of $499.99 is confirmed. To cancel the order, call our support at +1 888 555 0123
Your computer is infected with a virus! Call Microsoft support now, toll-free
This is Microsoft technical support, please install AnyDesk so we can fix your PC
I hacked your device and recorded you through your webcam. Send $900 in bitcoin or I will share the video with all your contacts
Earn $300 a day working from home, no experience needed. Message us on Telegram
We pay you to like YouTube videos. Make $200 daily, contact me on WhatsApp
I turned $500 into $5,000 in a week trading crypto, guaranteed profits, DM me
Double your bitcoin in 24 hours, risk free
To validate your wallet, please enter your recovery phrase
Is this you in this video? https://bit.ly/3xyz
omg look what they said about you https://insta-view.top/ab
Hey, can you send me the 6 digit code you just received? I sent it to you by mistake
Please reply with your password so we can keep your mailbox active
Your mailbox is almost full. Click below to upgrade your storage or your messages will be deleted
I'm stranded in London, my wallet was stolen. Can you send me some money by Western Union?
This is Officer Smith with the Social Security Administration. There is a warrant for your arrest, call us back immediately
Final notice: legal action will be taken by the IRS and a warrant has been issued. Pay immediately
Vote for my team please, you just have to log in with Steam: https://steam-vote.club
Hi, I accidentally reported your Steam account for fraud, please contact this admin on Discord
Free Discord Nitro for 3 months! https://discord-gifts.top
Get 10,000 free Robux here https://robux-free.fun
Hello, we want to sponsor your channel. Download the contract here (password 1234)
I am interested in your item. My shipping agent will pick it up, I will send you a link to receive the payment
I am the lawyer of a deceased client who left 8.5 million dollars and you are the beneficiary
I am a US Army soldier in Syria and I need your help to move a box of gold and money
You are entitled to compensation of £3,200. Reply with your bank details to receive it
Your Chase account is locked. Verify now: https://chase-secure-login.com
Bank of America alert: did you make this purchase? If not you, click here to dispute it
Your subscription will be renewed for $399. To cancel, call us at 1 800 555 0142
Your windows license has expired. Renew now to avoid losing your data
Your Facebook page violated our copyright policy and will be deleted. Appeal here: https://meta-appeal.netlify.app
Pay the deposit in bitcoin and I will keep the apartment for you
Sorry, wrong number! But you seem nice, where are you from?
You received a payment of $250. Click here to accept the transfer
`)

/** Ne doivent pas être signalés : la vie de tous les jours, et de vrais messages d'entreprises */
export const englishHonest = lines(`
Hey, are you coming to the party tonight?
Hi mum, I'll be home at 7, can you save me some dinner?
Mom, my phone is almost dead, I'll call you when I get home
Your verification code is 482913. Don't share this code with anyone.
G-482913 is your Google verification code.
Your Amazon order has shipped and will arrive tomorrow.
Your package was delivered. It was left at the front door.
Your parcel arrives today between 2 and 4 pm. Track it: https://www.dhl.com/track?id=5
Reminder: your dentist appointment is on Monday at 10 am. Reply to this message to confirm.
Can you pay me back the $20 for the tickets when you have time?
Thanks for the birthday gift, the card was so sweet!
Let's buy her a gift card for her birthday, what do you think?
I just won the match, you should have seen it!
Congratulations on the new job, you deserve it!
Did you see the video of the cat I sent you?
The library book is due on Friday, please bring it back
Meeting moved to 3 pm, the link is in the calendar
I lost my keys, can you open the door for me?
Your table for two is booked for Saturday at 8 pm. See you soon!
The police closed the road, so I'll be late
We can invest some time in the garden this weekend
Your monthly statement is ready. Log in to your account to view it.
Thank you for your payment. Your receipt is attached.
Your train to London leaves at 9:42 from platform 4
Do you want to play Fortnite with us tonight?
Stream starts at 9 tonight, come say hi: https://www.twitch.tv/keywoz
I finished the report, can you review it before Thursday?
Your password was changed successfully.
Your subscription has been renewed. Thank you for being with us.
Happy birthday grandma! We love you and we will visit you on Sunday
Your prescription is ready to pick up at the pharmacy
Look at this recipe, it's great: https://www.youtube.com/watch?v=abc
How to pay your taxes online: https://www.irs.gov/payments
Renew your vehicle tax at https://www.gov.uk/vehicle-tax
The dog has been to the vet and he is fine
I got paid today, dinner is on me
`)
