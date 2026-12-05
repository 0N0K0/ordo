import { prisma } from '../../src/db';
import { idOf, type Refs } from './load-workspace';
import { addFiles, addLink, createFolder } from '../../src/services/library/library';
import { addProjectFiles, addProjectLink } from '../../src/services/projects/project-resources';
import { pdfFile } from './mail';

/**
 * File of the fixtures.
 * @param {string} name File name.
 * @param {string} content Content.
 * @param {string} type Media type.
 * @returns {File} File.
 */
const file = (name: string, content: string, type: string) => new File([content], name, { type });

/**
 * Library and documents of the projects of the agency: folders (with sub-folders), files and links in them and at the
 * root, the invoice supporting a line of a movement of the treasury (given to its movement when created); links
 * (mock-ups, repository, test server) and files of the projects going on. Before the treasury.
 * @param {Refs} refs References of the professional workspace.
 * @returns {Promise<Map<string, string>>} Documents supporting movements, by their key in the story.
 */
export async function seedLibrary(refs: Refs): Promise<Map<string, string>> {
  // --- Library ----------------------------------------------------------------------------------------
  const admin = await createFolder('Administratif', null);
  const insurance = await createFolder('Assurances', admin.id);
  const contracts = await createFolder('Contrats', admin.id);
  const invoices = await createFolder('Factures fournisseurs', admin.id);
  const templates = await createFolder('Modèles', null);
  await createFolder('Archives', null);

  await addFiles(insurance.id, [pdfFile('Attestation RC Pro 2026.pdf', 'Attestation RC Pro 2026'), pdfFile('Contrat multirisque bureau.pdf', 'Contrat multirisque')]);
  await addLink(insurance.id, { title: 'Espace client de l’assureur', url: 'https://www.example.com/assurance', note: 'Identifiant dans le gestionnaire de mots de passe.' });
  await addFiles(contracts.id, [
    pdfFile('Bail commercial.pdf', 'Bail commercial'),
    file('Conditions générales de vente.md', '# Conditions générales de vente\n\n1. Objet\n2. Prix\n3. Paiement\n', 'text/markdown'),
  ]);
  const [receipt] = await addFiles(invoices.id, [pdfFile('Facture clavier et souris.pdf', 'Facture clavier et souris')]);
  await addFiles(templates.id, [file('Modèle de compte rendu.md', '# Compte rendu\n\n## Participants\n\n## Décisions\n\n## Actions\n', 'text/markdown')]);
  await addLink(templates.id, { title: 'Charte graphique', url: 'https://www.example.com/charte', note: null });
  await addLink(null, { title: 'Drive partagé', url: 'https://drive.example.com/atelier', note: 'Dossier partagé avec l’équipe.' });
  await addFiles(null, [file('Numéros utiles.txt', 'Accueil : 04 78 00 00 00\nInformatique : 04 78 00 00 01\n', 'text/plain')]);


  // --- Documents of the projects ------------------------------------------------------------------------
  for (const [index, key] of ['fournil', 'cabinet-maintenance', 'rhone-intranet', 'atelier-site'].entries()) {
    const project = await prisma.project.findUniqueOrThrow({ where: { id: idOf(refs.projects, key, 'projet') } });
    const slug = project.label
      .normalize('NFD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-');
    await addProjectLink(project.id, { label: 'Maquettes', url: `https://www.figma.com/file/${slug}`, note: index === 0 ? 'Version validée par le client.' : null });
    await addProjectLink(project.id, { label: 'Dépôt de code', url: `https://github.com/atelier-demo/${slug}`, note: null });
    if (index % 2 === 0) await addProjectLink(project.id, { label: 'Recette', url: `https://recette.example.com/${slug}`, note: 'Accès : demo / demo' });
    await addProjectFiles(project.id, [
      pdfFile('Cahier des charges.pdf', 'Cahier des charges'),
      file('Notes de lancement.md', `# ${project.label}\n\n- Objectifs\n- Planning\n- Contacts\n`, 'text/markdown'),
    ]);
  }
  return new Map(receipt ? [['keyboard-invoice', receipt.id]] : []);
}
