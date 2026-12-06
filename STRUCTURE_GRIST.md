# Structure Grist – professionnalisation sportive (Hauts-de-France)

Principe : **Reference List (RefList)** quand la relation n,n n'a aucun attribut ; **table de liaison** quand le lien porte une info (statut, rôle, date…).

## Tables principales

### Structures
| Colonne | Type | Remarque |
|---|---|---|
| Nom | Text | |
| Type | Choice | Association, Ville, Établissement d'enseignement, Club, Autre |
| Email, Telephone, Site_web | Text | |
| Adresse, Code_postal, Ville | Text | |
| Departement | Choice | Aisne, Nord, Oise, Pas-de-Calais, Somme |
| Longitude, Latitude | Numeric | remplis automatiquement par le widget |
| Proposition | Toggle | vrai = demande envoyée par un externe, à valider |
| Tags | RefList → Tags | |
| Etapes | RefList → Etapes | (remplace le champ « L'étape ») |

Colonnes formules (optionnel) :
- `Nb_dispositifs` = `len(Structures_Dispositifs.lookupRecords(Structure=$id))`
- `Contacts_noms` = `", ".join(c.Contact.Nom for c in Structures_Contacts.lookupRecords(Structure=$id))`

### Etapes
Ordre (Int), Nom (Text), Description (Text)

### Dispositifs
Nom (Text), Description (Text), Departement (Choice), Liens (Text, un lien par ligne),
**Etapes** (RefList → Etapes), **Tags** (RefList → Tags)

### Contacts
Nom, Prenom, Fonction, Email, Telephone (Text)

### Tags
Label (Text), Type (Choice : Public cible / Type de sport nautique / Saisonnalité)

## Tables de liaison (avec attributs)

| Table | Colonnes | Pourquoi une table |
|---|---|---|
| **Structures_Dispositifs** | Structure (Ref), Dispositif (Ref), Role (Choice : porteur / partenaire / financeur), Commentaire | le rôle de la structure dans le dispositif |
| **Structures_Contacts** | Structure (Ref), Contact (Ref), Principal (Toggle) | un contact peut être lié à plusieurs structures |
| **Structures_Etapes** *(optionnel)* | Structure (Ref), Etape (Ref), Statut (Choice), Date | si tu veux suivre le statut par étape ; sinon la RefList `Etapes` suffit |

## Droits (Access Rules)
Trois groupes via *Gérer les utilisateurs* : aucun accès / Lecteur (View) / Éditeur (Edit). Les propositions externes seront traitées plus tard avec une règle sur `Proposition`.

## Branchement du widget
1. Ajoute un widget **Custom** sur la table `Structures`.
2. URL : celle où tu héberges `index.html` (GitHub Pages, par ex.).
3. Niveau d'accès : **Full document access**.
