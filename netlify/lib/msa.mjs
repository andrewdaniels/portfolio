// The Master Services Agreement, as data. Wording is Andrew's original template
// ("Master Services Agreement – RSD Design LLC, DBA Andrew Daniels"), with a few IP
// clarifications carried over from the signed Lithary version (fallback license,
// further assurances, editable source files, Designer Tools identified at handoff).
// Client details come from the proposal; **double asterisks** mark bold lead-ins.

export const DESIGNER = {
  legalName: 'RSD Design LLC, DBA Andrew Daniels',
  short: 'RSD Design LLC',
  dba: 'Andrew Daniels',
  entity: 'a Texas limited liability company',
  signer: 'Andrew Daniels',
  title: 'Founding Designer',
  email: 'hello@andrewdaniels.design',
  address: '2400 McCullough Avenue, #12522, San Antonio, TX 78212',
};

const num = (n) => {
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  return words[n] ? `${words[n]} (${n})` : String(n);
};
export const rateText = (r) => `$${Number(r || 150).toLocaleString('en-US')}/hour`;
export const revisionsText = (n) => `${num(Number(n) || 2)} round${Number(n) === 1 ? '' : 's'}`;

/** "Lithary LLC, a Texas limited liability company" */
export function clientParty(client = {}) {
  const name = client.legalName || client.company || client.name;
  return client.entity ? `**${name}**, ${/^(a|an) /i.test(client.entity) ? client.entity : `a ${client.entity}`}` : `**${name}**`;
}

export function msaIntro({ client, effective }) {
  return `This Master Services Agreement (the "Agreement") is entered into as of ${effective} (the "Effective Date") by and between **RSD Design LLC**, a Texas limited liability company doing business as **Andrew Daniels** ("Designer"), and ${clientParty(client)} ("Client"). Designer and Client are each a "Party" and together the "Parties."`;
}

export function msaSections({ hourlyRate = 150 } = {}) {
  const rate = rateText(hourlyRate);
  return [
    ['1. Purpose and Structure', [
      '1.1 **Master terms.** This Agreement sets the general terms under which Designer provides product design, UX/UI, brand, research, prototyping, and related consulting services (the "Services") to Client. It does not by itself obligate either Party to start any project.',
      '1.2 **Statements of Work.** Each project will be described in a Statement of Work or a proposal signed or accepted in writing by both Parties (each an "SOW"). Each SOW will state the scope, deliverables, fees, payment schedule, timeline, number of revision rounds, and any project-specific terms. Each SOW is incorporated into and governed by this Agreement.',
      '1.3 **Order of precedence.** If an SOW conflicts with this Agreement, the SOW controls only for that project and only where the SOW expressly says it is overriding this Agreement. Otherwise this Agreement controls.',
    ]],
    ['2. Term', [
      'This Agreement begins on the Effective Date and continues until terminated under Section 13. If no SOW is active for twelve (12) consecutive months, either Party may end this Agreement by written notice. This Agreement continues to govern any SOW that is still in progress.',
    ]],
    ['3. Fees and Payment', [
      '3.1 **Fees.** Fees are set in each SOW and may be fixed-fee, hourly, or retainer-based.',
      '3.2 **Deposit.** Unless an SOW says otherwise, Client will pay fifty percent (50%) of the fixed fee as a deposit before work begins, and the remaining fifty percent (50%) upon delivery of the final deliverables. Work, and the project timeline, begin only once both Parties have signed the SOW and Designer has received the deposit. The deposit secures Designer\'s time on the schedule and is non-refundable except as stated in Section 13.',
      '3.3 **Invoices.** Invoices are due within fifteen (15) days of the invoice date unless the SOW states otherwise. Payment may be made by ACH, bank transfer, or another method Designer accepts. Client is responsible for any transfer or processing fees on its side.',
      '3.4 **Late payment.** Unpaid balances more than ten (10) days past due accrue a late fee of 1.5% per month, or the maximum allowed by law if lower. Designer may pause work on any SOW while an undisputed invoice is past due, and the timeline will be extended by the length of the pause. Final files are released after payment in full.',
      '3.5 **Disputed invoices.** Client will notify Designer in writing of any good-faith dispute within ten (10) days of receiving an invoice and will pay any undisputed portion on time.',
      '3.6 **Expenses.** Designer bears its own ordinary business costs. Project-specific third-party costs (such as stock imagery, fonts, software seats, research participant incentives, or travel) require Client\'s written approval in advance and will be billed at cost or purchased directly by Client.',
      '3.7 **Taxes.** Fees do not include sales, use, or similar taxes, which are Client\'s responsibility where applicable. Each Party is responsible for its own income taxes.',
    ]],
    ['4. Schedule and Delays', [
      '4.1 **Timeline.** Each SOW will state an estimated timeline, which starts once the SOW is signed and the deposit is received.',
      '4.2 **Changes to the schedule.** The schedule may be changed only by mutual written agreement (email is enough).',
      '4.3 **Client delays.** The timeline depends on Client providing feedback, content, approvals, and access on time. If Client\'s delay pushes the project back, deadlines move by at least the length of the delay. If a project is paused at Client\'s request or because Client is unresponsive for more than ten (10) business days, Designer may reschedule the remaining work to the next available opening and invoice for work completed to date.',
    ]],
    ['5. Changes to Scope', [
      `Any work outside the scope of an SOW, including added deliverables, extra revision rounds, or changes to direction after approval, requires a written change order or updated SOW agreed by both Parties before the work starts. A change order will state any change to fees and timeline. Unless agreed otherwise, additional work is billed at Designer's then-current hourly rate of ${rate}.`,
    ]],
    ['6. Client Responsibilities', [
      'Client will:',
      '(a) name one primary point of contact with authority to give feedback and approve work;',
      '(b) provide timely, consolidated feedback, normally within three (3) business days of each request;',
      '(c) provide the content, brand assets, data, accounts, and system access Designer reasonably needs; and',
      '(d) make sure it has the rights to any materials it provides to Designer ("Client Materials").',
    ]],
    ['7. Revisions, Review, and Acceptance', [
      '7.1 **Revisions.** Each SOW will state the number of revision rounds included. A revision round means one set of consolidated feedback on a deliverable. Additional rounds are handled under Section 5.',
      '7.2 **Acceptance.** Client will review each final deliverable within five (5) business days of delivery and either accept it or describe in writing how it does not meet the SOW. Designer will correct real nonconformities at no extra charge. A deliverable is accepted if Client does not respond within that period or uses it in production.',
      '7.3 **After acceptance.** Once accepted, Client is responsible for how deliverables are implemented, built, and maintained, unless an SOW includes that work. Designer is not responsible for changes made by Client or third parties after delivery.',
    ]],
    ['8. Intellectual Property', [
      '8.1 **Final deliverables.** Upon Designer\'s receipt of payment in full for an SOW, Designer assigns to Client all of Designer\'s rights, title, and interest in the final deliverables described in that SOW (the "Final Deliverables"), excluding Designer Tools and Third-Party Materials. Final Deliverables include the applicable editable source files, such as design files and libraries, design tokens, and documentation. Until full payment, Client has a limited license to review the work in progress for the project only.',
      'If any assignment of rights in the Final Deliverables is ineffective, Designer grants Client, to the extent legally permitted, an exclusive, perpetual, irrevocable, worldwide, royalty-free, transferable, and sublicensable license of equivalent scope. Designer will execute any additional documents reasonably requested by Client to confirm or perfect Client\'s ownership.',
      '8.2 **Designer Tools.** Designer keeps ownership of its pre-existing and generally applicable know-how, methods, processes, templates, frameworks, component libraries, code snippets, and design patterns, whether created before or during the engagement ("Designer Tools"). To the extent any Designer Tools are part of the Final Deliverables, Designer grants Client a perpetual, non-exclusive, worldwide, royalty-free license to use them as part of the Final Deliverables. Designer will identify any Designer Tools incorporated into the Final Deliverables in writing at handoff.',
      '8.3 **Concepts not selected.** Concepts, sketches, explorations, and other work not selected or not included in the Final Deliverables remain Designer\'s property.',
      '8.4 **Third-Party Materials.** Fonts, stock assets, icons, open-source software, and other third-party materials ("Third-Party Materials") are subject to their own licenses. Designer will identify them where practical, and Client is responsible for obtaining and maintaining any licenses needed for its use.',
      '8.5 **Client Materials.** Client keeps ownership of Client Materials and grants Designer a limited license to use them to perform the Services.',
      '8.6 **Moral rights.** To the extent allowed by law, Designer waives any moral rights in the Final Deliverables that would prevent Client from modifying them.',
    ]],
    ['9. Portfolio and Credit', [
      'Designer may display the Final Deliverables and a general description of the project in its portfolio, case studies, website, social media, and speaking or teaching materials, after the work is publicly released. Designer will not disclose Client\'s Confidential Information in doing so. Client may ask in writing to delay publication, or require that the work be anonymized, if the project is unreleased or sensitive, and Designer will honor reasonable requests. Designer may list Client\'s name as a client.',
    ]],
    ['10. Confidentiality', [
      '10.1 Each Party may receive non-public business, technical, product, financial, or user information from the other that is marked confidential or would reasonably be understood to be confidential ("Confidential Information"). The receiving Party will use it only to perform under this Agreement, protect it with reasonable care, and share it only with people who need it for the project and are bound by similar obligations.',
      '10.2 Confidential Information does not include information that is or becomes public through no fault of the receiving Party, was already known to it, is independently developed, or is lawfully received from a third party. A Party may disclose Confidential Information when required by law after giving the other Party reasonable notice where allowed.',
      '10.3 These obligations last for three (3) years after this Agreement ends, and for as long as the information remains a trade secret.',
    ]],
    ['11. Relationship of the Parties', [
      '11.1 **Independent contractor.** Designer is an independent contractor. Designer controls how, when, and where the Services are performed, provides its own equipment, and is responsible for its own taxes, insurance, and benefits. Nothing in this Agreement creates an employment, partnership, or agency relationship.',
      '11.2 **Subcontractors.** Designer may use qualified subcontractors with Client\'s prior approval (email is enough). Designer remains responsible for their work and for binding them to confidentiality and IP terms at least as protective as this Agreement.',
      '11.3 **Tools, including AI.** Designer may use industry-standard software, including AI-assisted tools, in performing the Services. Designer will not enter Client\'s Confidential Information into tools that use it to train models available to others, and will remain responsible for the quality and originality of the deliverables.',
      '11.4 **Non-exclusivity.** Designer may provide services to other clients, provided it complies with its confidentiality obligations.',
    ]],
    ['12. Warranties, Indemnities, and Liability', [
      '12.1 **Designer warranties.** Designer warrants that the Services will be performed in a professional and workmanlike manner, and that to Designer\'s knowledge the original work it creates will not infringe the intellectual property rights of a third party (excluding Client Materials and Third-Party Materials).',
      '12.2 **Client warranties.** Client warrants that it has the rights to all Client Materials and that its use of the deliverables will comply with applicable law.',
      '12.3 **Disclaimer.** Except as stated in this Agreement, the Services and deliverables are provided "as is," and Designer makes no other warranties, express or implied, including warranties of merchantability, fitness for a particular purpose, or any specific business result such as revenue, conversion, funding, or user growth.',
      '12.4 **Indemnification.** Each Party will defend and indemnify the other against third-party claims arising from its breach of its warranties in this Section 12. Client will also defend and indemnify Designer against third-party claims arising from Client Materials, from changes made to the deliverables by anyone other than Designer, or from Client\'s products, services, or business operations.',
      '12.5 **Limitation of liability.** Except for a Party\'s indemnity obligations, breach of confidentiality, or Client\'s obligation to pay fees, (a) neither Party will be liable for indirect, incidental, special, consequential, or punitive damages, or for lost profits, revenue, or data, and (b) each Party\'s total liability arising from this Agreement will not exceed the fees paid and payable under the SOW giving rise to the claim.',
    ]],
    ['13. Termination', [
      '13.1 **For convenience.** Either Party may terminate this Agreement or any SOW for any reason with fourteen (14) days\' written notice.',
      '13.2 **For cause.** Either Party may terminate immediately by written notice if the other materially breaches this Agreement and does not cure the breach within ten (10) days after receiving written notice of it.',
      '13.3 **Effect of termination.** On termination, Client will pay for all work performed and approved expenses incurred through the termination date. For a fixed-fee SOW, that amount is calculated based on the work completed, and is never less than the deposit. If Designer terminates for convenience, Designer will refund any prepaid amount not yet earned. Upon payment of all amounts owed, Section 8 applies to the work completed and paid for. Sections 3, 8, 9, 10, 12, 13.3, and 15 survive termination.',
    ]],
    ['14. Force Majeure', [
      'Neither Party is liable for delays caused by events beyond its reasonable control, such as illness or medical emergency, natural disaster, utility or internet outage, or government action, provided it notifies the other Party promptly. Affected deadlines will be extended accordingly. This Section does not excuse payment obligations.',
    ]],
    ['15. General Terms', [
      '15.1 **Dispute resolution.** The Parties will first try to resolve any dispute through good-faith discussion. If not resolved within thirty (30) days, the Parties will try non-binding mediation before filing suit, with mediation costs shared equally. Either Party may seek emergency injunctive relief or bring a claim in small-claims court without first mediating.',
      '15.2 **Governing law.** This Agreement is governed by the laws of the State of Texas, without regard to its conflict-of-laws rules. Any legal proceeding will be brought in the state or federal courts located in San Antonio, Texas.',
      '15.3 **Attorneys\' fees.** In any action to enforce this Agreement, including collection of unpaid fees, the prevailing Party may recover its reasonable attorneys\' fees and costs.',
      '15.4 **Notices.** Notices must be in writing and sent by email to the addresses in the signature block (or a later address a Party provides in writing). Notices are effective when sent, unless the sender receives a delivery failure.',
      '15.5 **Assignment.** Neither Party may assign this Agreement without the other\'s written consent, except to a successor in a merger, acquisition, or sale of substantially all of its assets, with notice to the other Party.',
      '15.6 **Entire agreement; amendments.** This Agreement and its SOWs are the entire agreement between the Parties about their subject matter and replace any prior understandings. Any change must be in writing and agreed by both Parties. Terms in a Client purchase order or vendor portal do not apply.',
      '15.7 **Severability; waiver.** If any provision is found unenforceable, it will be enforced to the maximum extent allowed and the rest of this Agreement remains in effect. Failure to enforce a provision is not a waiver.',
      '15.8 **Interpretation.** This Agreement was negotiated by both Parties and will not be construed against either one as the drafter. Headings are for convenience only.',
      '15.9 **Counterparts; e-signatures.** This Agreement and any SOW may be signed in counterparts and electronically, and electronic signatures and email acceptances are binding.',
    ]],
  ];
}
