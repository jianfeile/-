# Review round 1: copy fixes (idempotent).
import json
p='src/i18n.json'; d=json.load(open(p,encoding='utf-8'))
fr,en,zh=d['fr'],d['en'],d['zh']
def sub(t,k,a,b):
    assert a in t[k] or b in t[k], (k,a,t[k]); t[k]=t[k].replace(a,b)
# --- fr
fr['badge']="Mariage en croisière sur la Seine · à partir de ·"
sub(fr,'e2p',"pour une demande, un","pour une demande en mariage, un")
sub(fr,'f2a',"faire votre demande.","faire votre demande en mariage.")
fr['desc']="Cérémonie symbolique, cocktail et photos de mariage en bateau sur la Seine, face à la tour Eiffel. Photos de couple à Paris, robes de mariée. Devis gratuit."
# --- en
en['heroP']="A symbolic ceremony, cocktail reception and wedding photos aboard a boat, facing the Eiffel Tower. We prepare everything; you enjoy Paris."
en['st4']="Ceremony on board, cocktail reception, photos. Your wedding book follows."
en['e2p']="Vows, rings, a reading. The ceremony is symbolic and not legally binding: for a proposal, a vow renewal or to celebrate your wedding."
en['f4q']="Can we hire a dress without booking the cruise?"
en['st4h']="The big day"
en['onQuote']="Price on request"
en['ogDesc']="Symbolic ceremony on board, decoration and a wedding book, from €999. Couple photo shoots in Paris and bridal dresses at our atelier."
en['desc']="Symbolic ceremony, cocktail reception and wedding photos on a boat on the Seine, facing the Eiffel Tower. Couple shoots in Paris, bridal dresses. Free quote."
# --- zh
zh['heroP']="游船上的象征性仪式、酒会和婚纱照，背景就是埃菲尔铁塔。准备工作交给我们，你们只管享受巴黎。"
zh['o1a']="塞纳河游船上的象征性仪式"
zh['f1a']="船上的象征性仪式、布置和一本 Graphistudio 婚礼相册。报价里会按你们的日期写明时长、船只和人数。"
zh['a2']="我们与 PZ Paris 合作。这是一间婚礼摄影与婚纱工作室，自 2006 年起就在巴黎地区。仪式、拍摄和婚纱都由同一位对接人负责。"
zh['e2p']="交换誓言、戴上戒指、读一段文字。这是象征性仪式，不具法律效力，适合求婚、重温誓言或庆祝新婚。"
zh['f2a']="没有。这是象征性的仪式，用来庆祝你们的婚礼、重温誓言或求婚。在法国，民事结婚须在市政厅办理。"
zh['st2']="我们发给你们一份带明细和价格的方案。"
zh['f3a']="全程可以通过微信、WhatsApp 或邮件远程安排。预订之前你们会先收到书面报价。"
zh['cH2']="聊聊<br><em>你们的婚期</em>"
zh['t1']="999 欧元起"; zh['f1q']="999 欧元的套餐包含什么？"
zh['desc']="在塞纳河的游船上办一场仪式：埃菲尔铁塔作背景，仪式、布置和婚礼相册都由我们准备。另有巴黎情侣照、婚纱照和婚纱试穿，免费书面报价，可用中文沟通。"
zh['ogDesc']="船上象征性仪式、布置和婚礼相册，999 欧元起。也可预约巴黎情侣照、婚纱照和婚纱试穿。"
zh['siteDesc']="塞纳河游船婚礼、巴黎情侣照与婚纱照、婚纱礼服。"
# --- alt r2 (the photo is a couple by the sea, not a dress on a mannequin)
fr['alt']['r2']="Mariés enlacés au bord de la mer, long voile déployé"
en['alt']['r2']="A bride and groom embracing by the sea, her long veil spread out"
zh['alt']['r2']="海边相拥的新人，长头纱铺展开来"
# --- new keys
N={
 'cMail':("E-mail","Email","邮箱"),
 'price':("999 €","€999","999 €"),
 'dockWx':("WeChat","WeChat","微信"),
 'waSep':(" : ",": ","："),
 'cite':("Antoine de Saint-Exupéry, <i>Le Petit Prince</i>","Antoine de Saint-Exupéry, <i>The Little Prince</i>","圣埃克苏佩里《小王子》"),
 'errGuests':("Indiquez un nombre d'invités entre 1 et 500, en chiffres.","Please enter a number of guests between 1 and 500.","人数请填写 1 到 500 之间的整数。"),
 'reqHint':("Les champs marqués * sont nécessaires pour vous répondre.","Fields marked * are needed so we can reply.","带 * 的两项是回复你们所必需的。"),
 'noJs':("Le formulaire a besoin de JavaScript. Vous pouvez nous écrire directement par WhatsApp, e-mail ou téléphone, ci-contre.","This form needs JavaScript. You can contact us directly by WhatsApp, email or phone using the links alongside.","表单需要启用 JavaScript。你们也可以直接通过 WhatsApp、邮件或电话联系我们。"),
 'fmNote':("PZ Wedding utilise ces informations uniquement pour répondre à votre demande de devis et les conserve trois ans au plus. Vos droits et le détail :","PZ Wedding uses these details only to answer your quote request and keeps them for up to three years. Your rights and the details:","PZ Wedding 只把这些信息用于回复你们的咨询并准备报价，最多保存三年。你们的权利和详情见"),
 'fmNoteLink':("politique de confidentialité","privacy policy","隐私政策"),
 'ckP':("Avec votre accord, nous déposons des cookies pour mesurer l'audience du site et l'efficacité de nos publicités. Vous pouvez refuser, et changer d'avis à tout moment avec le lien « Cookies » en bas de page.","With your consent, we set cookies to measure visits to the site and the effectiveness of our advertising. You can refuse, and change your mind at any time using the “Cookies” link at the bottom of the page.","经你同意后，我们会写入 Cookie，用于统计访问量和衡量广告效果。你可以拒绝，也可以随时通过页面底部的“Cookie 设置”更改选择。"),
 'ckMore':("Outils utilisés et détails","Tools used and details","所用工具和详情"),
}
for k,(a,b,c) in N.items(): fr[k]=a; en[k]=b; zh[k]=c
json.dump(d,open(p,'w',encoding='utf-8'),ensure_ascii=False,indent=1)

# ---------------- privacy
p='src/privacy.json'; P=json.load(open(p,encoding='utf-8'))
P['updated']='2026-12-15'
def rep(l,a,b):
    assert a in P[l]['html'], (l,a[:40]); P[l]['html']=P[l]['html'].replace(a,b)
# cookies section: everything conditional lives in trackers / notrackers
rep('fr',"<p>Sans votre accord, ce site ne dépose aucun cookie de mesure ou de publicité. Votre choix est mémorisé dans votre navigateur (stockage local).</p>{{TRACKERS}}<p>Vous pouvez changer d'avis à tout moment avec le lien « Cookies » en bas de chaque page.</p>","{{TRACKERS}}")
rep('en',"<p>Without your consent, this website sets no analytics or advertising cookies. Your choice is remembered in your browser (local storage).</p>{{TRACKERS}}<p>You can change your mind at any time using the “Cookies” link at the bottom of every page.</p>","{{TRACKERS}}")
rep('zh',"<p>未经你同意，本网站不会写入任何统计或广告 Cookie。你的选择保存在浏览器本地。</p>{{TRACKERS}}<p>你可以随时通过页面底部的“Cookie 设置”更改选择。</p>","{{TRACKERS}}")
P['fr']['trackers']="<p>Sans votre accord, ce site ne dépose aucun cookie de mesure ou de publicité. Votre choix est mémorisé dans votre navigateur (stockage local) pendant 6 mois, puis la question vous est posée à nouveau.</p><p>Si vous acceptez, les outils suivants sont chargés : {{LIST}}. Ils déposent des cookies, peuvent transférer des données hors de l'Union européenne et servent à mesurer la fréquentation du site et l'efficacité de nos publicités. Base légale : votre consentement (article 6.1.a du RGPD).</p><p>Vous pouvez changer d'avis à tout moment avec le lien « Cookies » en bas de chaque page. Si vous retirez votre accord, les cookies déjà déposés par ces outils sont supprimés de votre navigateur.</p>"
P['fr']['notrackers']="<p>Ce site ne dépose aucun cookie de mesure d'audience ou de publicité et n'utilise aucun outil de suivi. C'est pourquoi aucun bandeau cookies n'est affiché.</p>"
P['en']['trackers']="<p>Without your consent, this website sets no analytics or advertising cookies. Your choice is remembered in your browser (local storage) for 6 months, after which we ask again.</p><p>If you accept, the following tools are loaded: {{LIST}}. They set cookies, may transfer data outside the European Union, and are used to measure visits to the site and the effectiveness of our advertising. Legal basis: your consent (GDPR Article 6(1)(a)).</p><p>You can change your mind at any time using the “Cookies” link at the bottom of every page. If you withdraw your consent, the cookies already set by these tools are deleted from your browser.</p>"
P['en']['notrackers']="<p>This website sets no analytics or advertising cookies and uses no tracking tools. That is why no cookie banner is shown.</p>"
P['zh']['trackers']="<p>未经你同意，本网站不会写入任何统计或广告 Cookie。你的选择在浏览器本地保存 6 个月，之后会再次询问。</p><p>如果你同意，网站会加载以下工具：{{LIST}}。它们会写入 Cookie，可能把数据传到欧盟以外，用于统计访问量和衡量广告效果。法律依据：你的同意（GDPR 第 6 条第 1 款 a 项）。</p><p>你可以随时通过页面底部的“Cookie 设置”更改选择。如果你撤回同意，这些工具已写入的 Cookie 会从你的浏览器中删除。</p>"
P['zh']['notrackers']="<p>本网站不写入任何统计或广告 Cookie，也没有使用任何跟踪工具，所以不会出现 Cookie 提示。</p>"
# required / optional fields
rep('fr',"ainsi que la langue de la page et la date d'envoi.</p>","ainsi que la langue de la page et la date d'envoi. Le nom et un e-mail ou un téléphone sont nécessaires pour vous répondre ; les autres champs sont facultatifs.</p>")
rep('en',"together with the page language and the time of sending.</p>","together with the page language and the time of sending. Your name and an email address or phone number are needed to reply to you; the other fields are optional.</p>")
rep('zh',"以及页面语言和提交时间。</p>","以及页面语言和提交时间。姓名以及邮箱或电话是回复你所必需的，其他栏目可以不填。</p>")
rep('en',"name, email or phone number, service, preferred date","name, email or phone number, package, preferred date")
rep('zh',"所选服务","所选套餐")
# retention: exact about the e-mail copy
rep('fr',"<p>Elles sont conservées trois ans au plus après votre demande, puis supprimées automatiquement. Vous pouvez demander leur suppression plus tôt.</p>","<p>La copie enregistrée sur le site est supprimée automatiquement trois ans au plus après votre demande ; l'e-mail de notification que nous recevons est conservé dans notre messagerie pendant la même durée au plus. Vous pouvez demander leur suppression plus tôt.</p>")
rep('en',"<p>It is kept for up to three years after your request and then deleted automatically. You can ask us to delete it sooner.</p>","<p>The copy stored on the website is deleted automatically no more than three years after your request; the notification email we receive is kept in our mailbox for no longer than the same period. You can ask us to delete both sooner.</p>")
rep('zh',"<p>信息最多保存三年，到期自动删除；你也可以要求我们提前删除。</p>","<p>网站上的记录自你提交之日起最多保存三年，到期自动删除；我们收到的通知邮件在邮箱中的保存时间也不超过三年。你也可以要求我们提前删除。</p>")
# IP hash wording + legal basis
rep('fr',"<p>Pour limiter les envois abusifs, une empreinte chiffrée de votre adresse IP est gardée pendant une heure. Votre adresse IP n'est pas enregistrée avec votre demande.</p>","<p>Pour limiter les envois abusifs, nous gardons pendant une heure environ une empreinte de votre adresse IP (hachage à clé, et non l'adresse elle-même), sur la base de notre intérêt légitime à protéger le formulaire (article 6.1.f du RGPD). Votre adresse IP n'est pas enregistrée avec votre demande.</p>")
rep('en',"<p>To limit abuse, an encrypted fingerprint of your IP address is kept for one hour. Your IP address is not stored with your request.</p>","<p>To limit abuse, we keep a keyed hash of your IP address (not the address itself) for about one hour, on the basis of our legitimate interest in protecting the form (GDPR Article 6(1)(f)). Your IP address is not stored with your request.</p>")
rep('zh',"<p>为了防止恶意提交，我们会把你 IP 地址的加密摘要保留一小时。IP 地址不会和你的咨询内容一起保存。</p>","<p>为了防止恶意提交，我们会把你 IP 地址的摘要（带密钥的哈希，不是地址本身）保留约一小时，依据是我们保护表单的正当利益（GDPR 第 6 条第 1 款 f 项）。IP 地址不会和你的咨询内容一起保存。</p>")
# WhatsApp prefill
rep('fr',"suit ses propres règles de confidentialité.</p>","suit ses propres règles de confidentialité. Le bouton « Continuer sur WhatsApp » du formulaire n'enregistre rien sur ce site : il ouvre WhatsApp avec un message déjà rempli à partir de ce que vous avez saisi, que vous pouvez modifier avant de l'envoyer.</p>")
rep('en',"is subject to that service's own privacy rules.</p>","is subject to that service's own privacy rules. The form's “Continue on WhatsApp” button stores nothing on this website: it opens WhatsApp with a message pre-filled from what you typed, which you can edit before sending.</p>")
rep('zh',"适用该服务自己的隐私规则。</p>","适用该服务自己的隐私规则。表单里的“{{FMWA}}”按钮不会在本网站保存任何内容：它会打开 WhatsApp，并把你填写的内容预先写进消息里，发送前你可以修改。</p>")
# recipients
rep('fr',"<p>L'équipe de PZ Wedding et, pour les besoins techniques, l'hébergeur du site{{HOST}} ainsi que Cloudflare, qui achemine et protège le trafic et traite à ce titre votre adresse IP. Cloudflare peut traiter des données hors de l'Union européenne, dans le cadre des clauses contractuelles types de la Commission européenne.</p>","<p>L'équipe de PZ Wedding.{{MAILBOX}} Pour les besoins techniques : l'hébergeur du site{{HOST}} ainsi que Cloudflare, qui achemine et protège le trafic et traite à ce titre votre adresse IP. {{ABROAD}} hors de l'Union européenne, dans le cadre du Data Privacy Framework UE–États-Unis ou des clauses contractuelles types de la Commission européenne.</p>")
rep('en',"<p>The PZ Wedding team and, for technical purposes, the website host{{HOST}} and Cloudflare, which routes and protects traffic and processes your IP address for that purpose. Cloudflare may process data outside the European Union under the European Commission's standard contractual clauses.</p>","<p>The PZ Wedding team.{{MAILBOX}} For technical purposes: the website host{{HOST}} and Cloudflare, which routes and protects traffic and processes your IP address for that purpose. {{ABROAD}} outside the European Union under the EU–US Data Privacy Framework or the European Commission's standard contractual clauses.</p>")
rep('zh',"<p>PZ Wedding 团队；出于技术需要，还有网站托管服务商{{HOST}}和 Cloudflare。Cloudflare 负责转发和保护网站流量，因此会处理你的 IP 地址，并可能依据欧盟委员会的标准合同条款在欧盟以外处理数据。</p>","<p>PZ Wedding 团队。{{MAILBOX}}出于技术需要，还有网站托管服务商{{HOST}}和 Cloudflare；Cloudflare 负责转发和保护网站流量，因此会处理你的 IP 地址。{{ABROAD}}依据欧盟—美国数据隐私框架或欧盟委员会的标准合同条款在欧盟以外处理数据。</p>")
P['fr'].update(mailbox=" Chaque demande nous est aussi transmise par e-mail sur notre messagerie{{PROVIDER}}.",abroad_one="Cloudflare peut traiter des données",abroad_two="Google et Cloudflare peuvent traiter des données",gmail=" Gmail (Google Ireland Ltd)")
P['en'].update(mailbox=" Each request is also sent to us by email, to our mailbox{{PROVIDER}}.",abroad_one="Cloudflare may process data",abroad_two="Google and Cloudflare may process data",gmail=" at Gmail (Google Ireland Ltd)")
P['zh'].update(mailbox="每条咨询还会通过电子邮件发到我们的邮箱{{PROVIDER}}。",abroad_one="Cloudflare 可能",abroad_two="Google 和 Cloudflare 可能",gmail="（Gmail，Google Ireland Ltd）")
# rights
rep('fr',"en écrivant à <a href=\"mailto:pz.studio.paris@gmail.com\">pz.studio.paris@gmail.com</a>. Nous répondons dans un délai d'un mois.</p>","en écrivant à <a href=\"mailto:pz.studio.paris@gmail.com\">pz.studio.paris@gmail.com</a>. Vous pouvez également définir des directives sur le sort de vos données après votre décès. Nous répondons dans un délai d'un mois.</p>")
rep('en',"<p>You can ask to access, correct, erase, restrict or receive a copy of your data, and object to its processing, by writing to <a href=\"mailto:pz.studio.paris@gmail.com\">pz.studio.paris@gmail.com</a>. We reply within one month.</p>","<p>You can ask to access, correct or erase your data, to restrict its processing, to receive it in a reusable format (portability), and object to its processing, by writing to <a href=\"mailto:pz.studio.paris@gmail.com\">pz.studio.paris@gmail.com</a>. Under French law you can also give instructions about what happens to your data after your death. We reply within one month.</p>")
rep('zh',"<p>你可以要求查阅、更正、删除自己的信息，限制或反对我们处理，或索取一份副本。请写信至 <a href=\"mailto:pz.studio.paris@gmail.com\">pz.studio.paris@gmail.com</a>，我们会在一个月内答复。</p>","<p>你可以要求查阅、更正、删除自己的信息，限制或反对我们处理，或以可再利用的格式取回这些信息（可携带权）。请发邮件至 <a href=\"mailto:pz.studio.paris@gmail.com\">pz.studio.paris@gmail.com</a>，我们会在一个月内答复。根据法国法律，你还可以就身后如何处理你的信息作出指示。</p>")
json.dump(P,open(p,'w',encoding='utf-8'),ensure_ascii=False,indent=1)
print('ok', len(fr['desc']), len(en['desc']))
