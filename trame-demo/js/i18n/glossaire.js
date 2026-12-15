/* Trame — glossaire : termes partagés (boutons, champs, statuts, menus, rôles, sigles, parcours de démonstration).
   Source de référence : tools/i18n/glossaire.md. Les autres dictionnaires (socle, groupe-a/b/c) s'appuient sur ces mots :
   un texte composé (« Statut · Entreprise ») est traduit morceau par morceau grâce à ce fichier.
   Format de chaque ligne : [français, anglais (britannique), chinois simplifié]. */
(function () {
  'use strict';
  var I = window.TR.i18n, en = {}, zh = {};
  function T(rows) { rows.forEach(function (r) { en[r[0]] = r[1]; zh[r[0]] = r[2]; }); }

  /* ---- Marques, sigles et noms propres laissés tels quels ---- */
  I.keep(['Trame', 'Microsoft 365', 'Microsoft Teams', 'Microsoft Entra ID', 'Microsoft', 'Teams', 'Outlook', 'Moodle', 'LinkedIn', 'Excel', 'Word', 'Qualiopi', 'OPCO', 'CPF', 'FDFP', 'RNCP', 'France Travail', 'EDOF', 'Transitions Pro', 'Atlas', 'SEPA', 'IBAN', 'SIRET', 'RCCM', 'NPS', 'CRM', 'LMS', 'SCIM', 'OpenID Connect', 'SMS', 'PDF', 'CSV', 'XML', 'Factur-X', 'Sage', 'Stripe', 'DocuSign', 'Yousign', 'Paris', 'Lyon', 'Abidjan']);

  /* ---- Actions et boutons ---- */
  T([
    ['Enregistrer', 'Save', '保存'], ['Enregistrer les modifications', 'Save changes', '保存修改'], ['Annuler', 'Cancel', '取消'], ['Fermer', 'Close', '关闭'],
    ['Confirmer', 'Confirm', '确认'], ['Valider', 'Validate', '确认提交'], ['Rechercher', 'Search', '搜索'], ['Rechercher…', 'Search…', '搜索…'],
    ['Ajouter', 'Add', '添加'], ['Créer', 'Create', '创建'], ['Modifier', 'Edit', '编辑'], ['Supprimer', 'Delete', '删除'], ['Retirer', 'Remove', '移除'],
    ['Envoyer', 'Send', '发送'], ['Renvoyer', 'Resend', '重新发送'], ['Relancer', 'Send a reminder', '催办'], ['Ouvrir', 'Open', '打开'], ['Voir', 'View', '查看'],
    ['Voir le détail', 'View details', '查看详情'], ['Voir tout', 'View all', '查看全部'], ['Imprimer', 'Print', '打印'], ['Copier', 'Copy', '复制'],
    ['Télécharger', 'Download', '下载'], ['Exporter', 'Export', '导出'], ['Importer', 'Import', '导入'], ['Filtrer', 'Filter', '筛选'], ['Effacer', 'Clear', '清除'],
    ['Réinitialiser', 'Reset', '重置'], ['Retour', 'Back', '返回'], ['Suivant', 'Next', '下一步'], ['Précédent', 'Previous', '上一步'], ['Terminer', 'Finish', '完成'],
    ['Clôturer', 'Close off', '结案'], ['Rouvrir', 'Reopen', '重新开启'], ['Signer', 'Sign', '签署'], ['Générer', 'Generate', '生成'], ['Actualiser', 'Refresh', '刷新'],
    ['Nouveau', 'New', '新建'], ['Nouvelle', 'New', '新建'], ['Plus', 'More', '更多'], ['Afficher', 'Show', '显示'], ['Masquer', 'Hide', '隐藏'],
    ['Oui', 'Yes', '是'], ['Non', 'No', '否'], ['OK', 'OK', '确定'], ['Facultatif', 'Optional', '选填'], ['Obligatoire', 'Required', '必填'],
    ['Tous', 'All', '全部'], ['Toutes', 'All', '全部'], ['Tout', 'All', '全部'], ['Aucun', 'None', '无'], ['Aucune', 'None', '无'], ['À traiter', 'To do', '待处理'],
    ['À venir', 'Upcoming', '即将开始'], ['Aujourd’hui', 'Today', '今天'], ['aujourd’hui', 'today', '今天'], ['Demain', 'Tomorrow', '明天'], ['demain', 'tomorrow', '明天'],
    ['Hier', 'Yesterday', '昨天'], ['hier', 'yesterday', '昨天'], ['Tous les états', 'All statuses', '全部状态'], ['Tous les types', 'All types', '全部类型'],
    ['Tous les programmes', 'All programmes', '全部培训项目'], ['Toutes les sessions', 'All sessions', '全部班期'], ['Tous les sites', 'All sites', '全部校区'],
    ['Aucun résultat', 'No results', '没有结果'], ['Rien pour l’instant', 'Nothing yet', '暂无内容'], ['Cet écran a rencontré une erreur', 'This screen ran into an error', '此页面出现错误'],
    ['Modifiez les filtres pour élargir la recherche.', 'Change the filters to widen the search.', '请调整筛选条件以扩大搜索范围。'],
    ['Copié dans le presse-papiers', 'Copied to the clipboard', '已复制到剪贴板'], ['Copie impossible', 'Copy failed', '复制失败'],
    ['sélectionnez le texte manuellement', 'select the text manually', '请手动选择文本'], ['Fil d’Ariane', 'Breadcrumb', '面包屑导航'],
    ['Code à scanner', 'Code to scan', '扫描二维码'], ['Zone de signature', 'Signature area', '签名区域'], ['Effacer le tracé', 'Clear signature', '清除签名'],
    ['Les événements apparaîtront ici au fil du dossier.', 'Events will appear here as the file progresses.', '档案进展中的事件将显示在这里。'],
    ['{0} événements plus anciens non affichés.', '{0} older events not shown.', '另有 {0} 条较早的事件未显示。'],
    ['{0} lignes affichées sur {1}. Affinez les filtres pour voir les autres.', '{0} rows shown out of {1}. Refine the filters to see the others.', '共 {1} 行，已显示 {0} 行。请细化筛选条件查看其余内容。'],
    ['{0} affichées', '{0} shown', '已显示 {0}'], ['{0} lignes', '{0} rows', '{0} 行'], ['{0} événements', '{0} events', '{0} 条事件'], ['{0} autres', '{0} others', '另外 {0} 项'], ['{0} et {1} autres', '{0} and {1} others', '{0} 等另外 {1} 人']
  ]);

  /* ---- Unités, durées, formats ---- */
  T([
    ['{0} h', '{0} h', '{0} 小时'], ['h', 'h', '小时'], ['{0} j', '{0} d', '{0} 天'], ['j', 'd', '天'], ['jour', 'day', '天'], ['jours', 'days', '天'], ['{0} jour', '{0} day', '{0} 天'], ['{0} jours', '{0} days', '{0} 天'],
    ['{0} mois', '{0} months', '{0} 个月'], ['mois', 'months', '个月'], ['{0} an', '{0} year', '{0} 年'], ['{0} ans', '{0} years', '{0} 年'], ['minutes', 'minutes', '分钟'], ['{0} minutes', '{0} minutes', '{0} 分钟'],
    ['dans {0} j', 'in {0} days', '{0} 天后'], ['il y a {0} j', '{0} days ago', '{0} 天前'], ['{0} à {1}', '{0} at {1}', '{0} {1}'], ['du {0} au {1}', 'from {0} to {1}', '{0} 至 {1}'],
    ['{0} sur {1}', '{0} of {1}', '{0} / {1}'], ['sur {0} jours', 'over {0} days', '共 {0} 天'], ['{0} sur 5', '{0} out of 5', '{0} / 5 分'], ['F CFA', 'CFA francs', '西非法郎'],
    ['Matin', 'Morning', '上午'], ['matin', 'morning', '上午'], ['Après-midi', 'Afternoon', '下午'], ['après-midi', 'afternoon', '下午'], ['Journée', 'Full day', '全天'], ['journée', 'full day', '全天'],
    ['Demi-journée', 'Half-day', '半天'], ['demi-journée', 'half-day', '半天'], ['Date', 'Date', '日期'], ['Dates', 'Dates', '日期'], ['Date de début', 'Start date', '开始日期'], ['Date de fin', 'End date', '结束日期'],
    ['Heure', 'Time', '时间'], ['Horaires', 'Hours', '时间安排'], ['Première journée', 'First day', '第一天'], ['Premier jour', 'First day', '第一天'], ['Durée', 'Duration', '时长']
  ]);

  /* ---- Champs courants ---- */
  T([
    ['Nom', 'Name', '姓名'], ['Prénom', 'First name', '名'], ['Nom de famille', 'Last name', '姓'], ['E-mail', 'Email', '电子邮箱'], ['Téléphone', 'Phone', '电话'],
    ['Adresse', 'Address', '地址'], ['Ville', 'City', '城市'], ['Pays', 'Country', '国家'], ['France', 'France', '法国'], ['Côte d’Ivoire', 'Côte d’Ivoire', '科特迪瓦'], ["Côte d'Ivoire", 'Côte d’Ivoire', '科特迪瓦'],
    ['Statut', 'Status', '状态'], ['État', 'Status', '状态'], ['Type', 'Type', '类型'], ['Montant', 'Amount', '金额'], ['Total', 'Total', '合计'], ['Prix', 'Price', '价格'],
    ['Objet', 'Subject', '事由'], ['Motif', 'Reason', '原因'], ['Numéro', 'Number', '编号'], ['Référence', 'Reference', '编号'], ['ID', 'ID', '编号'], ['Lieu', 'Location', '地点'],
    ['Site', 'Site', '校区'], ['Salle', 'Room', '教室'], ['Entité', 'Entity', '法人实体'], ['Origine', 'Source', '来源'], ['Source', 'Source', '来源'], ['Notes', 'Notes', '备注'], ['Note', 'Note', '备注'],
    ['Commentaire', 'Comment', '评语'], ['Description', 'Description', '说明'], ['Intitulé', 'Title', '名称'], ['Titre', 'Title', '标题'], ['Libellé', 'Label', '名称'],
    ['Niveau', 'Level', '级别'], ['Modalité', 'Format', '授课方式'], ['Places', 'Places', '名额'], ['Capacité', 'Capacity', '容量'], ['Objectifs', 'Objectives', '培训目标'],
    ['Public et prérequis', 'Audience and prerequisites', '适用对象与前置条件'], ['Accessibilité', 'Accessibility', '无障碍'], ['Statistiques', 'Statistics', '统计'],
    ['Moyenne', 'Average', '平均'], ['Satisfaction', 'Satisfaction', '满意度'], ['Assiduité', 'Attendance', '出勤率'], ['Chiffre d’affaires', 'Revenue', '营业额'], ['Taux de réussite', 'Pass rate', '通过率'],
    ['Remplissage', 'Fill rate', '满班率'], ['remplissage', 'fill rate', '满班率'], ['satisfaction', 'satisfaction', '满意度'], ['alertes', 'alerts', '提醒'], ['{0} alertes', '{0} alerts', '{0} 条提醒'],
    ['Signature', 'Signature', '签名'], ['Signataire', 'Signatory', '签署人'], ['Document', 'Document', '文档'], ['Documents', 'Documents', '文档'], ['Aperçu', 'Preview', '预览'],
    ['Destinataire', 'Recipient', '收件人'], ['Payeur', 'Payer', '付款方'], ['Financeur', 'Funder', '资助方'], ['financeur', 'funder', '资助方'], ['Financement', 'Funding', '资金来源'],
    ['Financement personnel', 'Self-funded', '自费'], ['Personnel', 'Personal', '个人'], ['Entreprise', 'Company', '企业'], ['entreprise', 'company', '企业'], ['Particulier', 'Individual', '个人'],
    ['Salarié', 'Employee', '在职员工'], ['Prestataire', 'Contractor', '外部合作讲师'], ['Vacataire', 'Visiting lecturer', '兼职讲师'], ['Contact', 'Contact', '联系人'], ['Personne', 'Person', '人员'], ['Personnes', 'People', '人员'],
    ['Apprenant', 'Learner', '学员'], ['Apprenants', 'Learners', '学员'], ['{0} apprenant', '{0} learner', '{0} 名学员'], ['{0} apprenants', '{0} learners', '{0} 名学员'],
    ['Formateur', 'Trainer', '讲师'], ['Formateurs', 'Trainers', '讲师'], ['Intervenant', 'Trainer', '讲师'], ['Intervenants', 'Trainers', '讲师'], ['Intervenant référent', 'Lead trainer', '主讲讲师'],
    ['Conseiller', 'Advisor', '顾问'], ['Gestionnaire', 'Coordinator', '专员'], ['Programme', 'Programme', '培训项目'], ['Programmes', 'Programmes', '培训项目'], ['Session', 'Session', '班期'], ['Sessions', 'Sessions', '班期'],
    ['Séance', 'Class', '课次'], ['Séances', 'Classes', '课次'], ['Formation', 'Training', '培训'], ['Formations', 'Training courses', '培训课程'], ['Inscription', 'Enrolment', '报名'], ['Inscriptions', 'Enrolments', '报名'],
    ['Inscrit', 'Enrolled', '已报名'], ['Dossier', 'File', '档案'], ['Dossiers', 'Files', '档案'], ['Dossier {0}', 'File {0}', '档案 {0}'], ['Session {0}', 'Session {0}', '班期 {0}'], ['Promotion {0}', 'Class of {0}', '{0} 届'],
    ['Cohorte {0}', 'Cohort {0}', '{0} 组'], ['{0} inscrits', '{0} enrolled', '已报名 {0} 人'], ['{0} place', '{0} place', '{0} 个名额'], ['{0} places', '{0} places', '{0} 个名额'], ['{0} sessions', '{0} sessions', '{0} 个班期'],
    ['{0} factures', '{0} invoices', '{0} 张发票'], ['{0} participants au minimum', '{0} participants minimum', '至少 {0} 名学员'], ['{0} réponses', '{0} responses', '{0} 份回复']
  ]);

  /* ---- Menu et espaces ---- */
  T([
    ['Pilotage', 'Dashboard', '驾驶舱'], ['Développement', 'Business development', '业务拓展'], ['Scolarité', 'Academic administration', '教务'], ['Qualité', 'Quality', '质量'], ['Gestion', 'Operations', '运营管理'], ['Plateforme', 'Platform', '平台'],
    ['Opportunités', 'Opportunities', '商机'], ['Opportunité', 'Opportunity', '商机'], ['Comptes et contacts', 'Accounts and contacts', '客户与联系人'], ['Comptes', 'Accounts', '客户'], ['Compte', 'Account', '客户'],
    ['Catalogue', 'Catalogue', '课程目录'], ['Planning', 'Timetable', '排课'], ['Présences', 'Attendance', '出勤'], ['Évaluations', 'Evaluations', '评价'], ['Certifications', 'Certifications', '认证'],
    ['Facturation', 'Billing', '开票与收款'], ['Automatisations', 'Automations', '自动化'], ['Automatisation', 'Automation', '自动化'], ['Connecteurs', 'Connectors', '系统连接'], ['Paramètres', 'Settings', '设置'],
    ['Formations et contact', 'Courses and contact', '课程与联系'], ['Site web', 'Website', '网站'], ['Site web public', 'Public website', '公开网站'], ['Back-office', 'Back office', '业务后台'], ['équipe', 'team', '团队'],
    ['Portail apprenant', 'Learner portal', '学员门户'], ['Portail formateur', 'Trainer portal', '讲师门户'], ['Portail entreprise', 'Company portal', '企业门户'], ['Retour au back-office', 'Back to the back office', '返回业务后台'],
    ['Navigation', 'Navigation', '导航'], ['Navigation principale', 'Main navigation', '主导航'], ['Changer d’espace', 'Switch workspace', '切换空间'], ['Périmètre', 'Scope', '范围'], ['Rôle', 'Role', '角色'],
    ['Direction', 'Management', '管理层'], ['Conseiller formation', 'Training advisor', '培训顾问'], ['Gestionnaire de formation', 'Training coordinator', '培训专员'], ['Finance', 'Finance', '财务'],
    ['Rechercher une personne, une entreprise, une session ou une facture', 'Search for a person, company, session or invoice', '搜索人员、企业、班期或发票'], ['Personne, entreprise, session, facture…', 'Person, company, session, invoice…', '人员、企业、班期、发票…'],
    ['Recherche globale', 'Global search', '全局搜索'], ['Aucun résultat pour « {0} »', 'No results for “{0}”', '没有找到与“{0}”相关的结果'],
    ['Démonstration', 'Demo', '演示'], ['démonstration', 'demo', '演示'], ['Démonstration {0}', 'Demo {0}', '演示版 {0}'], ['données fictives', 'fictitious data', '虚构数据'], ['Parcours de démonstration', 'Demo walkthrough', '演示流程'],
    ['Personnes, entreprises et montants fictifs. Aucun e-mail n’est réellement envoyé ; les saisies restent dans ce navigateur.', 'People, companies and amounts are fictitious. No email is actually sent; entries stay in this browser.', '人员、企业和金额均为虚构。系统不会真正发送任何邮件；录入的内容仅保存在当前浏览器中。'],
    ['Cette démonstration nécessite JavaScript.', 'This demo requires JavaScript.', '此演示需要启用 JavaScript。'],
    ['Ce que voit un visiteur sur le site de l’école : chaque demande arrive directement dans le CRM.', 'What a visitor sees on the school’s website: every request goes straight into the CRM.', '访客在学院网站上看到的内容：每一条咨询都会直接进入 CRM。'],
    ['Vous voyez le portail tel que le voit', 'You are viewing the portal as it appears to', '当前视角：'],
    ['. Ce qui est fait ici apparaît aussitôt côté équipe.', '. Anything done here appears straight away on the team side.', '。在此所做的操作会立即同步到团队端。'],
    ['Réinitialiser la démonstration ?', 'Reset the demo?', '重置演示数据？'], ['Toutes les saisies faites pendant la démonstration seront effacées et les données fictives d’origine rétablies.', 'Everything entered during the demo will be erased and the original fictitious data restored.', '演示期间录入的所有内容都将被清除，并恢复为原始的虚构数据。'],
    ['Données de démonstration rétablies', 'Demo data restored', '演示数据已恢复'],
    ['Trame · démonstration', 'Trame · demo', 'Trame · 演示'],
    ['Trame : plateforme unifiée pour un organisme de formation continue et une école de management. Démonstration interactive, données fictives.', 'Trame: a unified platform for a continuing-education provider and management school. Interactive demo, fictitious data.', 'Trame：面向继续教育机构与管理学院的一体化平台。交互式演示，数据均为虚构。']
  ]);

  /* ---- Parcours de démonstration (fenêtre « Parcours de démonstration ») ---- */
  T([
    ['Neuf étapes, du premier contact au pilotage. Comptez une quinzaine de minutes. Chaque étape ouvre l’écran concerné.', 'Nine steps, from first contact to management reporting. Allow about fifteen minutes. Each step opens the relevant screen.', '共九个步骤，从首次接触到经营管理，约需十五分钟。每一步都会打开对应的页面。'],
    ['Un visiteur demande une brochure sur le site', 'A visitor requests a brochure on the website', '访客在网站上申请课程手册'],
    ['La demande arrive dans le CRM, sans ressaisie : contact dédoublonné, conseiller attribué, accusé de réception envoyé.', 'The request lands in the CRM with no re-keying: duplicate contact merged, advisor assigned, acknowledgement sent.', '咨询无需重复录入即进入 CRM：自动合并重复联系人、分配顾问并发送回执。'],
    ['Le conseiller fait avancer l’opportunité', 'The advisor moves the opportunity forward', '顾问推进商机'],
    ['Glissez la carte jusqu’à « Gagné » : le devis part, puis le dossier d’inscription s’ouvre.', 'Drag the card to “Won”: the quote goes out, then the enrolment file opens.', '将卡片拖到“赢单”：报价单随即发出，随后自动建立报名档案。'],
    ['Le gestionnaire complète le dossier', 'The coordinator completes the file', '培训专员补全档案'],
    ['Cochez les pièces, envoyez la convention : la signature électronique valide l’inscription.', 'Tick off the documents and send the agreement: the e-signature confirms the enrolment.', '勾选已收材料并发送培训协议：电子签名完成后报名即生效。'],
    ['Tout le reste se fait seul', 'Everything else happens automatically', '其余环节全部自动完成'],
    ['Compte Microsoft 365, inscription Moodle, convocation, échéancier de facturation : une règle, un journal.', 'Microsoft 365 account, Moodle enrolment, joining instructions, billing schedule: one rule, one log.', 'Microsoft 365 账号、Moodle 选课、报到通知、开票计划：一条规则，一份日志。'],
    ['Le planning signale les conflits', 'The timetable flags conflicts', '排课自动提示冲突'],
    ['Une salle et un formateur réservés deux fois : déplacez la séance pour lever le conflit.', 'A room and a trainer booked twice: move the class to clear the conflict.', '教室和讲师被重复预订：移动课次即可消除冲突。'],
    ['Les apprenants émargent sur leur téléphone', 'Learners sign in on their phones', '学员用手机签到'],
    ['Ouvrez une séance, signez depuis le téléphone simulé, clôturez la feuille.', 'Open a class, sign from the simulated phone, close the sheet.', '打开一节课，在模拟手机上签名，然后结束签到表。'],
    ['La facturation suit le service fait', 'Billing follows services delivered', '开票随服务完成而推进'],
    ['Échéances, part OPCO ou CPF, relances automatiques, export comptable, euro et franc CFA.', 'Instalments, OPCO or CPF share, automatic reminders, accounting export, euros and CFA francs.', '分期付款、OPCO 或 CPF 承担部分、自动催款、会计导出，支持欧元与西非法郎。'],
    ['La conformité Qualiopi se lit en continu', 'Qualiopi compliance is visible at all times', 'Qualiopi 合规情况实时可见'],
    ['Chaque indicateur est alimenté par les données réelles : preuves prêtes pour l’audit.', 'Every indicator is fed by live data: evidence ready for the audit.', '每项指标均由真实数据驱动：审核所需的佐证随时备齐。'],
    ['La direction voit tout sur un écran', 'Management sees everything on one screen', '管理层一屏掌握全局'],
    ['Chiffre d’affaires, remplissage, satisfaction, alertes : Paris, Lyon et Abidjan consolidés.', 'Revenue, fill rate, satisfaction, alerts: Paris, Lyon and Abidjan consolidated.', '营业额、满班率、满意度、提醒事项：巴黎、里昂、阿比让三地合并呈现。']
  ]);

  /* ---- Statuts (js/core/rules.js) ---- */
  T([
    ['Nouveau', 'New', '新建'], ['Qualifié', 'Qualified', '已确认意向'], ['Proposition envoyée', 'Proposal sent', '已发送方案'], ['Négociation', 'Negotiation', '商务谈判'], ['Gagné', 'Won', '赢单'], ['Perdu', 'Lost', '输单'],
    ['Pré-inscrit', 'Pre-enrolled', '预报名'], ['Dossier incomplet', 'File incomplete', '材料不全'], ['Admis, signature en attente', 'Admitted, awaiting signature', '已录取，待签署'], ['Admis', 'Admitted', '已录取'], ['En formation', 'In training', '培训中'],
    ['Terminé', 'Completed', '已结束'], ['Abandon', 'Withdrawn', '中途退出'], ['Annulé', 'Cancelled', '已取消'], ['Planifiée', 'Scheduled', '已排期'], ['Confirmée', 'Confirmed', '已确认开班'], ['En cours', 'In progress', '进行中'],
    ['Terminée', 'Completed', '已结束'], ['Annulée', 'Cancelled', '已取消'], ['Échéance prévue', 'Instalment scheduled', '计划付款'], ['Brouillon', 'Draft', '草稿'], ['Émise', 'Issued', '已开具'], ['Payée en partie', 'Partly paid', '部分已付'],
    ['En retard', 'Overdue', '已逾期'], ['Payée', 'Paid', '已付款'], ['Généré', 'Generated', '已生成'], ['Envoyé', 'Sent', '已发送'], ['À signer', 'To be signed', '待签署'], ['Signé', 'Signed', '已签署'], ['Archivé', 'Archived', '已归档'],
    ['Présent', 'Present', '出席'], ['Retard', 'Late', '迟到'], ['Absence justifiée', 'Excused absence', '请假（有证明）'], ['Absent', 'Absent', '缺勤'], ['Clôturée', 'Closed', '已结束'], ['À clôturer', 'To close', '待结束'],
    ['En attente de signature', 'Awaiting signature', '待签署'], ['signature en attente', 'awaiting signature', '待签署'], ['Conforme', 'Compliant', '合规'], ['conforme', 'compliant', '合规'], ['Active', 'Active', '启用'], ['Réussie', 'Successful', '成功'],
    ['automatique', 'automatic', '自动'], ['À chaud', 'End of course', '课程结束时'], ['Facturé', 'Invoiced', '已开票'], ['Encaissé', 'Collected', '已收款'], ['Reste à encaisser', 'Left to collect', '待收款'], ['Reste dû', 'Balance due', '应付余额'], ['Solde', 'Balance', '余额']
  ]);

  /* ---- Financement, pièces, sources commerciales, motifs de perte (js/core/rules.js) ---- */
  T([
    ['OPCO (plan de développement des compétences)', 'OPCO (skills development plan)', '培训经费机构（OPCO，企业培训计划）'], ['CPF — Mon Compte Formation', 'CPF — Mon Compte Formation', '个人培训账户（CPF — Mon Compte Formation）'],
    ['Mon Compte Formation', 'Mon Compte Formation', '个人培训账户（Mon Compte Formation）'], ['Transitions Pro (projet de transition professionnelle)', 'Transitions Pro (career transition project)', 'Transitions Pro（职业转换项目）'],
    ['FDFP (Côte d’Ivoire)', 'FDFP (Côte d’Ivoire)', '科特迪瓦职业培训发展基金（FDFP）'], ["FDFP (Côte d'Ivoire)", 'FDFP (Côte d’Ivoire)', '科特迪瓦职业培训发展基金（FDFP）'],
    ['Caisse des Dépôts', 'Caisse des Dépôts', '法国存托银行（Caisse des Dépôts）'], ['Virement Caisse des Dépôts', 'Caisse des Dépôts transfer', '法国存托银行转账'], ['OPCO + Entreprise', 'OPCO + company', 'OPCO + 企业'],
    ['Pièce d’identité', 'Proof of identity', '身份证明'], ['CV à jour', 'Up-to-date CV', '最新简历'], ['Copie du dernier diplôme', 'Copy of latest diploma', '最高学历证书复印件'], ['Test de positionnement', 'Placement test', '入学水平测试'],
    ['Accord de financement', 'Funding agreement', '资助确认函'], ['Règlement intérieur accepté', 'Internal regulations accepted', '已确认内部规章'], ['Règlement intérieur', 'Internal regulations', '内部规章'], ['Convention ou contrat signé', 'Agreement or contract signed', '培训协议或合同已签署'],
    ['Site web', 'Website', '网站'], ['Recommandation', 'Referral', '推荐'], ['Salon professionnel', 'Trade show', '行业展会'], ['Appel entrant', 'Inbound call', '来电咨询'], ['Partenaire', 'Partner', '合作伙伴'], ['Ancien participant', 'Former participant', '往期学员'],
    ['Budget reporté', 'Budget postponed', '预算推迟'], ['Concurrent retenu', 'Competitor chosen', '选择了竞争对手'], ['Financement refusé', 'Funding refused', '资助被拒'], ['Dates incompatibles', 'Dates incompatible', '日期冲突'], ['Sans réponse', 'No response', '无回复'],
    ['Acompte à l’inscription', 'Deposit on enrolment', '报名时预付定金'], ['Solde au service fait', 'Balance on completion of service', '服务完成后结清尾款'], ['Première échéance', 'First instalment', '首期付款'], ['Échéance de mi-parcours', 'Mid-course instalment', '中期付款'], ['mi-parcours', 'mid-course', '中期'],
    ['CRM', 'CRM', 'CRM'], ['Pédagogie', 'Teaching', '教学'], ['Échéances', 'Instalments', '付款期次'], ['Échéance', 'Instalment', '付款期次'], ['Virement', 'Bank transfer', '银行转账'], ['Prélèvement SEPA', 'SEPA direct debit', 'SEPA 直接扣款'], ['Carte bancaire', 'Bank card', '银行卡']
  ]);

  /* ---- Documents ---- */
  T([
    ['Convention de formation', 'Training agreement', '培训协议'], ['Contrat de formation professionnelle', 'Vocational training contract', '职业培训合同'], ['Convocation', 'Joining instructions', '报到通知'], ['convocation', 'joining instructions', '报到通知'],
    ['Certificat de réalisation', 'Certificate of completion', '培训完成证明'], ['Attestation de fin de formation', 'End-of-course attestation', '结业证明'], ['Feuille d’émargement', 'Attendance sheet', '签到表'], ['Facture', 'Invoice', '发票'], ['Devis', 'Quote', '报价单'],
    ['Diplôme', 'Diploma', '文凭'], ['Certificat', 'Certificate', '证书'], ['Attestation de compétences', 'Skills attestation', '能力证明'], ['Relevé de notes', 'Transcript', '成绩单'], ['Programme de formation', 'Training programme', '培训方案'], ['Facture de formation', 'Training invoice', '培训发票'],
    ['Référentiel Qualiopi', 'Qualiopi framework', 'Qualiopi 评审标准'], ['Indicateur {0}', 'Indicator {0}', '指标 {0}'], ['Critère {0}', 'Criterion {0}', '标准 {0}'], ['Le fil du dossier', 'File timeline', '档案动态'], ['Le fil', 'Timeline', '动态']
  ]);

  /* ---- Termes métier fréquents ---- */
  T([
    ['Présentiel', 'In person', '线下'], ['À distance', 'Remote', '远程'], ['Mixte', 'Blended', '混合'], ['Diplômant', 'Degree-awarding', '学历学位类'], ['Certifiant', 'Certifying', '认证类'], ['Formation courte', 'Short course', '短期培训'],
    ['Parcours', 'Pathway', '学习路径'], ['Objet et session', 'Subject and session', '事项与班期'], ['Réclamation', 'Complaint', '投诉'], ['Réclamations', 'Complaints', '投诉'], ['{0} réclamation', '{0} complaint', '{0} 件投诉'], ['{0} réclamations', '{0} complaints', '{0} 件投诉'],
    ['Taux d’obtention des certifications', 'Certification success rate', '认证通过率'], ['Évaluation à chaud', 'End-of-course evaluation', '课程结束评价'], ['Évaluation à froid', 'Follow-up evaluation', '跟踪评价'],
    ['Qualité du contenu', 'Quality of content', '内容质量'], ['Qualité de l’animation', 'Quality of delivery', '授课质量'], ['Organisation et accueil', 'Organisation and welcome', '组织与接待'], ['Supports et ressources', 'Materials and resources', '教材与资源'], ['Atteinte des objectifs', 'Achievement of objectives', '目标达成度'],
    ['Plateforme pédagogique', 'Learning platform', '学习平台'], ['Signature électronique', 'E-signature', '电子签名'], ['Classe virtuelle', 'Virtual classroom', '虚拟课堂'], ['classes virtuelles', 'virtual classes', '虚拟课堂'], ['Bloc de compétences', 'Competency block', '能力模块'], ['blocs de compétences', 'competency blocks', '能力模块'],
    ['référent handicap', 'disability officer', '残障支持专员'], ['Délai de rétractation', 'Cooling-off period', '撤销期'], ['Exonération de TVA', 'VAT exempt', '免征增值税'], ['net de taxe', 'net of tax', '不含税'], ['Total HT', 'Total excl. VAT', '不含税合计'], ['Total TTC', 'Total incl. VAT', '含税合计'],
    ['Euro', 'Euro', '欧元'], ['Franc CFA', 'CFA franc', '西非法郎'], ['Reste à payer', 'Amount still due', '尚需支付'], ['Déjà réglé', 'Already paid', '已支付'], ['Désignation', 'Description', '项目'], ['Règlements', 'Payments', '付款记录'], ['Règlement', 'Payment', '付款']
  ]);

  /* Libellés de session « Session janvier » → « January session » / 1月班 */
  T([
    ['Session janvier', 'January session', '1月班'],
    ['Session février', 'February session', '2月班'],
    ['Session mars', 'March session', '3月班'],
    ['Session avril', 'April session', '4月班'],
    ['Session mai', 'May session', '5月班'],
    ['Session juin', 'June session', '6月班'],
    ['Session juillet', 'July session', '7月班'],
    ['Session août', 'August session', '8月班'],
    ['Session septembre', 'September session', '9月班'],
    ['Session octobre', 'October session', '10月班'],
    ['Session novembre', 'November session', '11月班'],
    ['Session décembre', 'December session', '12月班']
  ]);

  I.add('en', en);
  I.add('zh', zh);

  /* ---- Motifs partagés ---- */
  I.addPatterns('en', [
    [/^Bonjour ([^,]+),$/, 'Hello $1,'], [/^Bonjour ([^,]+)$/, 'Hello $1'], [/^Bonjour,?$/, 'Hello,']
  ]);
  /* Formes courtes des étiquettes de domaine (ui.sys). */
  I.add('en', { 'étiquette : Scolarité': 'Academics' });
  I.addPatterns('zh', [
    [/^Bonjour ([^,]+),$/, '$1，您好：'], [/^Bonjour ([^,]+)$/, '$1，您好'], [/^Bonjour,?$/, '您好：']
  ]);
})();
