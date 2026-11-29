const annees = [
  "2009", "2011", "2013", "2015",
  "2017", "2019", "2021"
];

let anneeCourante = "2009";

const svg = d3.select("#map");
const tooltip = d3.select("#tooltip");

const projection = d3.geoConicConformal()
  .center([2.454071, 46.279229])
  .scale(2800)
  .translate([450, 325]);

const path = d3.geoPath().projection(projection);

const color = d3.scaleSequential(d3.interpolateBlues);


// Mettre les codes de département au même format
// Par exemple : 1 devient 01, mais 2A et 2B restent inchangés

function codeDepartement(code) {
  const texte = String(code ?? "").trim().toUpperCase();

  return /^\d$/.test(texte) ? "0" + texte : texte;
}


// Lecture du CSV ADEME
// Certains fichiers utilisent ; au lieu de ,

function lireCSV(texte) {
  texte = texte.replace(/^\uFEFF/, "");

  const premiereLigne = texte.split(/\r?\n/)[0];
  const separateur = premiereLigne.includes(";") ? ";" : ",";

  return d3.dsvFormat(separateur).parse(texte);
}

// Convertir le tonnage en nombre
// Accepte les décimales avec . ou ,

function nombre(texte) {
  const valeur = String(texte ?? "")
    .replace(/[\s\u00A0\u202F]/g, "");

  return parseFloat(
    valeur.includes(",")
      ? valeur.replace(/\./g, "").replace(",", ".")
      : valeur
  );
}


Promise.all([
  d3.text("data/dechets.csv"),
  d3.json("data/departements.geojson")
]).then(function([texteCSV, geojson]) {

  const donnees = lireCSV(texteCSV);

  // Premier filtre demandé : DEEE en 2011

  const deee2011 = donnees.filter(d =>
    String(d.L_TYP_REG_DECHET).trim() === "DEEE" &&
    String(d.ANNEE).trim() === "2011"
  );

  console.log("DEEE en 2011 :", deee2011.length, "lignes");


  // 3. Préparer les valeurs de chaque département

  const departements = new Map();

  geojson.features.forEach(function(dept) {
    dept.properties.valeursParAnnee = {};

    departements.set(
      codeDepartement(dept.properties.code),
      dept
    );
  });

  donnees.forEach(function(ligne) {

    if (String(ligne.L_TYP_REG_DECHET).trim() !== "DEEE") {
      return;
    }

    const annee = String(ligne.ANNEE).trim();

    if (!annees.includes(annee)) {
      return;
    }

    // Le fichier ADEME utilise C_DEPT
    const code = codeDepartement(
      ligne.C_DEPT ?? ligne.DEPARTEMENT
    );

    const dept = departements.get(code);
    const tonnage = nombre(ligne.TONNAGE_T);

    if (!dept || !Number.isFinite(tonnage)) {
      return;
    }

    // Additionner les valeurs si plusieurs lignes existent

    const valeurs = dept.properties.valeursParAnnee;

    valeurs[annee] = (valeurs[annee] ?? 0) + tonnage;
  });


  // 5. Dessiner la carte une seule fois

  const chemins = svg.selectAll("path")
    .data(geojson.features)
    .join("path")
    .attr("class", "department")
    .attr("d", path)


    // Afficher le tooltip au survol

    .on("mouseover", function(event, d) {

      const valeur =
        d.properties.valeursParAnnee[anneeCourante];

      const texte = valeur == null
        ? "Donnée indisponible"
        : Math.round(valeur).toLocaleString("fr-FR") + " t";

      tooltip
        .style("opacity", 1)
        .html(
          "<strong>" + d.properties.nom + "</strong><br>" +
          anneeCourante + " : " + texte
        );
    })


    // Suivre la position de la souris

    .on("mousemove", function(event) {

      tooltip
        .style("left", (event.pageX + 12) + "px")
        .style("top", (event.pageY - 30) + "px");
    })


    // Masquer le tooltip

    .on("mouseout", function() {
      tooltip.style("opacity", 0);
    });

  function drawMap(annee) {

    anneeCourante = annee;

    // Récupérer les tonnages de l'année

    const valeurs = geojson.features
      .map(d => d.properties.valeursParAnnee[annee])
      .filter(v => v != null);


    // Calculer les bornes de l'échelle de couleurs

    const [min, max] = valeurs.length
      ? d3.extent(valeurs)
      : [0, 1];

    color.domain([
      min,
      min === max ? max + 1 : max
    ]);


    // Actualiser les couleurs des départements

    chemins
      .transition()
      .duration(400)
      .style("fill", function(d) {

        const valeur =
          d.properties.valeursParAnnee[annee];

        return valeur == null
          ? "#e5e9ee"
          : color(valeur);
      });


    // Mettre à jour les informations affichées

    d3.select("#map-year").text(annee);
    d3.select("#annee-label").text(annee);

    d3.select("#min-value")
      .text(Math.round(min).toLocaleString("fr-FR") + " t");

    d3.select("#max-value")
      .text(Math.round(max).toLocaleString("fr-FR") + " t");

    const total = d3.sum(valeurs);

    d3.select("#total-tonnage")
      .text(Math.round(total).toLocaleString("fr-FR"));

    d3.select("#departments-count")
      .text(valeurs.length);
  }

  d3.select("#slider").on("input", function() {

    const annee = annees[+this.value];

    drawMap(annee);
  });

  drawMap("2009");

  d3.select("#message").style("display", "none");

}).catch(function(error) {

  console.error(error);

  d3.select("#message").text(
    "Erreur de chargement : vérifiez les deux fichiers dans le dossier data."
  );
});
