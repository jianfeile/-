# Glossaire Trame — français, anglais, chinois simplifié

Référence commune des quatre traducteurs. Les mots les plus fréquents sont déjà traduits dans `js/i18n/glossaire.js` ; ce document donne la terminologie à respecter dans **tous** les dictionnaires.

## Règles

- **Ton** : interface de logiciel professionnel (SaaS B2B), concise, sans familiarité. Les libellés de boutons sont à l’impératif ou à l’infinitif court (« Enregistrer » → *Save* / 保存).
- **Anglais** : orthographe britannique (*programme*, *enrolment*, *organisation*, *cancelled*), casse de phrase (« Training agreement », jamais « Training Agreement » dans une phrase ; majuscule initiale seule pour un libellé), « email » sans trait d’union, dates `14 Dec 2026`, montants `€12,000`.
- **Chinois** : chinois simplifié naturel tel qu’utilisé dans les logiciels B2B en Chine continentale ; pas de traduction mot à mot. Ponctuation chinoise pleine chasse（，。：；）pour les phrases ; pas d’espace entre caractères chinois ; espace entre un mot latin ou un nombre et un caractère chinois facultative (rester cohérent). Montants `€12,000`, dates `2026年12月14日`.
- **Sigles et dispositifs français** (OPCO, CPF, Qualiopi, FDFP, RNCP, France Travail, EDOF, Transitions Pro, SEPA, SIRET) : conservés tels quels ; en chinois, glose entre parenthèses **à la première mention d’un texte** seulement, sans infobulle (exemple : `培训经费机构（OPCO）`), puis le sigle seul.
- **Noms de personnes, d’entreprises, de sites et de salles** : jamais traduits (ils sont reconnus automatiquement et laissés tels quels).
- **Marques** : Microsoft 365, Teams, Outlook, Moodle, LinkedIn… inchangées (liste `I.keep` dans `glossaire.js`).
- Un terme = une traduction, partout. En cas de doute, ce glossaire prime.
- **Ponctuation chinoise automatique** : `js/core/i18n.js` (`zhFix`) convertit après coup les « , », « ( », « ; », « : » et le « . » final latins collés à des caractères chinois en ponctuation pleine chasse, et remplace les énumérations de mots courts par « 、 » (销售、教务、质量). Écrire quand même la ponctuation pleine chasse dans les dictionnaires. De même, `enFix` pose « : » et « ; » contre le mot en anglais, des apostrophes et guillemets typographiques, et accorde « 0 instalments ».
- **Libellés de session** : « Session janvier » → *January session* / 1月班 (lignes dédiées dans `glossaire.js`).
- `formateur` et `intervenant` : même traduction (*trainer* / 讲师) ; `apprenant` et `stagiaire` : *learner* / 学员.

## Termes

| Français | Anglais | Chinois | Note |
| --- | --- | --- | --- |
| Trame | Trame | Trame | nom du produit |
| organisme de formation | training provider | 培训机构 | |
| école de management | management school | 管理学院 | |
| formation continue | continuing education | 继续教育 | |
| pilotage / cockpit | dashboard | 驾驶舱 | écran de synthèse de la direction |
| opportunité | opportunity | 商机 | CRM |
| pipeline | pipeline | 销售漏斗 | |
| prospect, demande | lead, enquiry | 线索 | |
| compte (CRM) | account | 客户 | entreprise cliente |
| entreprise cliente | client company | 客户企业 | |
| contact | contact | 联系人 | |
| conseiller formation | training advisor | 培训顾问 | rôle |
| gestionnaire de formation | training coordinator | 培训专员 | rôle |
| direction | management | 管理层 | rôle |
| programme | programme | 培训项目 | fiche du catalogue |
| catalogue | catalogue | 课程目录 | |
| session | session | 班期 | une édition datée d’un programme ; « Session janvier » → *January session* / 1月班 |
| promotion | class of … | …届 | « Promotion 2025 » → *Class of 2025* / 2025 届 |
| cohorte | cohort | 学员组 | |
| séance | class | 课次 | un créneau de cours |
| demi-journée | half-day | 半天 | |
| planning | timetable | 排课 | écran de planification |
| conflit | conflict | 冲突 | salle ou formateur réservé deux fois |
| inscription | enrolment | 报名 | |
| pré-inscrit | pre-enrolled | 预报名 | |
| admis | admitted | 已录取 | |
| dossier (d’inscription) | enrolment file / file | 报名档案 / 档案 | |
| fil du dossier | file timeline | 档案动态 | |
| pièce (justificative) | supporting document | 证明材料 | |
| convention de formation | training agreement | 培训协议 | avec une entreprise |
| contrat de formation professionnelle | vocational training contract | 职业培训合同 | avec un particulier |
| convocation | joining instructions | 报到通知 | |
| émargement | attendance signing | 签到 | |
| feuille d’émargement | attendance sheet | 签到表 | |
| présences | attendance | 出勤 | |
| assiduité | attendance rate | 出勤率 | |
| financeur | funder | 资助方 | |
| payeur | payer | 付款方 | |
| OPCO | OPCO | 培训经费机构（OPCO） | opérateur de compétences |
| CPF | CPF | 个人培训账户（CPF） | Mon Compte Formation |
| FDFP | FDFP | 科特迪瓦职业培训发展基金（FDFP） | |
| France Travail | France Travail | France Travail（法国就业服务机构） | |
| Transitions Pro | Transitions Pro | Transitions Pro（职业转换项目） | |
| EDOF | EDOF | EDOF（CPF 在线申报平台） | |
| Qualiopi | Qualiopi | Qualiopi（法国培训质量认证） | |
| indicateur (Qualiopi) | indicator | 指标 | 32 indicateurs |
| critère (Qualiopi) | criterion | 标准 | 7 critères |
| preuve | evidence | 佐证材料 | audit |
| audit | audit | 审核 | |
| réclamation | complaint | 投诉 | |
| action d’amélioration | improvement action | 改进措施 | |
| certification | certification | 认证 | |
| certificat de réalisation | certificate of completion | 培训完成证明 | |
| attestation de fin de formation | end-of-course attestation | 结业证明 | |
| attestation de compétences | skills attestation | 能力证明 | |
| diplôme | diploma | 文凭 | |
| bloc de compétences | competency block | 能力模块 | |
| RNCP | RNCP | RNCP（国家职业资格目录） | |
| jury | jury | 评审委员会 | |
| VAE | VAE (accreditation of prior experience) | 经验认证（VAE） | |
| mention | grading (e.g. merit) | 评级 | « Sans mention », « Bien »… |
| test de positionnement | placement test | 入学水平测试 | |
| facture | invoice | 发票 | |
| avoir | credit note | 贷项通知单 | |
| échéance | instalment | 付款期次 | une ligne de l’échéancier |
| échéancier | payment schedule | 付款计划 | |
| date d’échéance | due date | 到期日 | |
| service fait | services delivered | 服务完成 | « Solde au service fait » |
| devis | quote | 报价单 | |
| acompte | deposit | 定金 | |
| relance | reminder | 催办 | « relance de paiement » : 催款提醒 ; les écrans de facturation disent 催款 |
| encaissement, encaissé | collection, collected | 收款，已收款 | |
| TVA, HT, TTC | VAT, excl. VAT, incl. VAT | 增值税，不含税，含税 | |
| franc CFA | CFA franc | 西非法郎 | |
| formateur | trainer | 讲师 | |
| intervenant | trainer | 讲师 | même traduction que formateur |
| intervenant extérieur, prestataire | external trainer, contractor | 外部讲师 | |
| vacataire | visiting lecturer | 兼职讲师 | |
| apprenant, stagiaire | learner | 学员 | « Stagiaire » (contrat) → *Learner*, pas *trainee* |
| salarié | employee | 在职员工 | |
| site | site | 校区 | Paris, Lyon, Abidjan |
| salle | room | 教室 | |
| entité | legal entity | 法人实体 | entité française / ivoirienne |
| présentiel | in person | 线下 | |
| à distance | remote | 远程 | |
| mixte | blended | 混合 | |
| classe virtuelle | virtual classroom | 虚拟课堂 | jamais 线上课堂 |
| plateforme pédagogique | learning platform | 学习平台 | Moodle |
| intra-entreprise | in-house | 企业内训 | |
| inter-entreprises | open enrolment | 公开班 | |
| sur mesure | tailor-made | 定制 | |
| remplissage | fill rate | 满班率 | |
| seuil d’ouverture | minimum numbers to run | 开班人数下限 | |
| liste d’attente | waiting list | 候补名单 | |
| capacité | capacity | 容量 | |
| places | places | 名额 | |
| évaluation à chaud | end-of-course evaluation | 课程结束评价 | |
| évaluation à froid | follow-up evaluation | 跟踪评价 | |
| satisfaction | satisfaction | 满意度 | |
| recommandation nette (NPS) | net promoter score (NPS) | 净推荐值（NPS） | |
| référent handicap | disability officer | 残障支持专员 | |
| délai de rétractation | cooling-off period | 撤销期 | |
| dédit | withdrawal penalty | 违约金 | |
| règlement intérieur | internal regulations | 内部规章 | jamais « house rules » ni 校规 |
| livret d’accueil | welcome pack | 入学手册 | |
| signature électronique | e-signature | 电子签名 | |
| piste d’audit | audit trail | 审计轨迹 | |
| automatisation | automation | 自动化 | |
| règle (d’automatisation) | rule | 规则 | |
| déclencheur | trigger | 触发条件 | |
| journal | log | 日志 | |
| connecteur | connector | 系统连接 | écran « Connecteurs » : 系统连接 |
| paramètres | settings | 设置 | |
| plateforme | platform | 平台 | groupe de menu |
| portail apprenant / formateur / entreprise | learner / trainer / company portal | 学员 / 讲师 / 企业门户 | |
| site web public | public website | 公开网站 | |
| back-office | back office | 业务后台 | |
| périmètre | scope | 范围 | filtre par site |
| tableau de bord | dashboard | 仪表盘 | |
| à signer | to be signed | 待签署 | statut de document |
| en retard | overdue | 已逾期 | facture |
| retard | late | 迟到 | présence ; ≠ facture en retard |
| absence justifiée | excused absence | 请假（有证明） | |
| brouillon | draft | 草稿 | |
| démonstration | demo | 演示 | |
| données fictives | fictitious data | 虚构数据 | |
| réinitialiser | reset | 重置 | |
| enregistrer / annuler / fermer | save / cancel / close | 保存 / 取消 / 关闭 | |
| rechercher | search | 搜索 | |
| e-mail | email | 电子邮箱（字段）/ 邮件（消息） | |
| téléphone | phone | 电话 | |
| statut / état | status | 状态 | |
| absence | absence | 缺勤 | jamais 缺席 |
| scolarité (service) | registrar’s office / academic records | 教务 | ≠ 学籍 (dossier scolaire) |
| colonnes (vue kanban) | board | 看板 | ≠ 列 |
| émargé (compteur « 8 / 11 signatures ») | signed | 已签到 | |
| liste d’éléments courts | A, B and C | A、B、C | 、 en chinois |
