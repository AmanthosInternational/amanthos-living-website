/*
 * Werte von Amanthos Living fuer die Zahlung in der eigenen Seite (window.amZahlungDrinHaus). Der
 * Baustein js/zahlung-drin.js liegt in mehreren Websites gleich, alles Eigene steht hier. Die Seite
 * ergaenzt api und ereignis und gibt das Ganze an amZahlungDrin.einrichten(); fehlt diese Datei,
 * richtet sie den Baustein nicht ein, und es bleibt beim Zahlungslink.
 *
 * texte: de und en nennen nur, was von der Vorgabe im Baustein abweicht, die Zahl ist die Stelle im
 * Text einer Ansicht. Die anderen fuenf Sprachen stehen ganz hier, sonst erschiene Englisch. Die
 * Bestaetigung kommt nicht sofort, sondern innerhalb rund einer Stunde.
 *
 * mitKurtaxe(betrag): dieselben Werte, der Dialog nennt neben dem Gesamtbetrag die Kurtaxe, die nicht
 * darin steckt; betrag als 'CHF 18.00', leer heisst keine. Vor jeder Zahlung neu an einrichten() geben.
 * Stil: ES5, wie booking.js.
 */
window.amZahlungDrinHaus = {
  haeuser: ['GBAL', 'NYAL', 'GNBE'],
  kontakt: { postfach: 'info@amanthosliving.com', telefon: '+41 41 562 97 00' },
  // Ab der Wurzel, die Buchungsmaske steht auch auf Unterseiten.
  verweise: {
    de: { agb: '/terms/#de', datenschutz: '/privacy/', impressum: '/imprint/' },
    en: { agb: '/terms/', datenschutz: '/privacy/', impressum: '/imprint/' }
  },
  kurtaxe: {
    de: 'Die Kurtaxe von {kurtaxe} ist nicht enthalten und wird separat belastet.',
    en: 'The city tax of {kurtaxe} is not included and is charged separately.',
    fr: 'La taxe de séjour de {kurtaxe} n\'est pas comprise et est facturée séparément.',
    it: 'La tassa di soggiorno di {kurtaxe} non è inclusa e viene addebitata separatamente.',
    ja: '宿泊税{kurtaxe}は含まれておらず、別途請求されます。',
    ko: '숙박세({kurtaxe})는 포함되어 있지 않으며 별도로 청구됩니다.',
    zh: '城市税{kurtaxe}未包含在内，另行收取。'
  },
  texte: {
    de: {
      pruefung: { 2: 'Die Prüfung dauert länger als üblich. Ist die Zahlung bestätigt, erhalten Sie die Bestätigung innerhalb rund einer Stunde per E-Mail. Bitte buchen Sie nicht erneut.' },
      gebucht: ['Zahlung erfolgreich, Ihr Apartment ist gebucht', 'Vielen Dank. Die Bestätigung erhalten Sie innerhalb rund einer Stunde per E-Mail.'],
      nicht_verfuegbar: { 0: 'Das Apartment ist nicht mehr verfügbar' },
      knopf: { andere: 'Andere Zahlart' }
    },
    en: {
      pruefung: { 2: 'The check is taking longer than usual. Once the payment is confirmed, you will receive the confirmation by email within about an hour. Please do not book again.' },
      gebucht: ['Payment successful, your apartment is booked', 'Thank you. You will receive the confirmation by email within about an hour.'],
      nicht_verfuegbar: { 0: 'The apartment is no longer available' },
      knopf: { andere: 'Another way to pay' }
    },
    fr: {
      zahlen: ['Paiement sécurisé', 'Montant total {betrag}. Votre réservation n\'est effectuée qu\'une fois le paiement réussi.', 'Le paiement est en cours de préparation.'],
      pruefung: ['Nous vérifions votre paiement', 'Cela peut prendre jusqu\'à une minute. Veuillez laisser cette page ouverte et ne pas réserver à nouveau.', 'La vérification prend plus de temps que d\'habitude. Dès que le paiement est confirmé, vous recevrez la confirmation par e-mail dans un délai d\'environ une heure. Veuillez ne pas réserver à nouveau.'],
      bank: ['Votre paiement n\'est pas encore confirmé', 'Si vous avez interrompu le paiement auprès de votre banque, vous pouvez recommencer. Si le paiement a tout de même été autorisé, nous le verrons et finaliserons votre réservation.'],
      abgebrochen: ['Le paiement a été interrompu', 'Vous n\'avez pas été débité. Si votre banque a réservé le montant, il sera libéré. Vous pouvez maintenant réserver à nouveau.'],
      gebucht: ['Paiement réussi, votre appartement est réservé', 'Merci. Vous recevrez la confirmation par e-mail dans un délai d\'environ une heure.'],
      abgelehnt: ['Le paiement a été refusé', 'Vous n\'avez pas été débité. Veuillez essayer avec une autre carte ou nous écrire pour un autre moyen de paiement.', 'Vous n\'avez pas été débité et aucune réservation n\'a été effectuée. Veuillez relancer une recherche ou nous écrire pour un autre moyen de paiement.', 'Vous n\'avez pas été débité et aucune réservation n\'a été effectuée. Vos données sont toujours là : veuillez essayer avec une autre carte ou nous écrire pour un autre moyen de paiement.'],
      nicht_verfuegbar: ['L\'appartement n\'est plus disponible', 'Vous n\'avez pas été débité, le montant réservé sera libéré.'],
      klaerung: ['Nous finalisons votre réservation', 'Paiement reçu, la confirmation suivra par e-mail. Veuillez ne pas réserver à nouveau.'],
      geaendert: ['Cette offre n\'est plus à jour', 'Le prix ou la disponibilité a changé, veuillez relancer une recherche. Vous n\'avez pas été débité.'],
      fehler: ['Le paiement n\'a pas pu démarrer', 'Vous n\'avez pas été débité, veuillez relancer une recherche.'],
      knopf: { andere: 'Autre moyen de paiement', nochmals: 'Utiliser une autre carte', pruefen: 'Vérifier le statut', abbrechen: 'Annuler et recommencer', neu: 'Nouvelle recherche', wieder: 'Retour à vos données', zu: 'Fermer' },
      karte: 'Carte', nummer: 'Numéro de réservation', agb: 'Nos conditions générales de vente (CGV) s\'appliquent.', datenschutz: 'Politique de confidentialité', fragen: 'Des questions ? Nous vous aidons volontiers :', impressum: 'Contact', locale: 'fr-FR',
      app: { bank: { 1: 'Si vous avez interrompu le paiement dans l\'application, vous pouvez recommencer. Si le paiement a tout de même été autorisé, nous le verrons et finaliserons votre réservation.' }, abgebrochen: { 1: 'Si vous avez tout de même autorisé le paiement dans l\'application, le montant vous sera restitué. Vous pouvez maintenant réserver à nouveau.' }, abgelehnt: { 1: 'Vous n\'avez pas été débité. Veuillez réessayer ou choisir un autre moyen de paiement.', 3: 'Vous n\'avez pas été débité et aucune réservation n\'a été effectuée. Vos données sont toujours là : veuillez réessayer ou nous écrire pour un autre moyen de paiement.' }, nicht_verfuegbar: { 1: 'Aucune réservation n\'a été effectuée, le montant autorisé vous sera restitué.' }, knopf: { nochmals: 'Choisir un autre moyen de paiement' } }
    },
    it: {
      zahlen: ['Pagamento sicuro', 'Importo totale {betrag}. La prenotazione viene effettuata solo dopo il pagamento riuscito.', 'Stiamo preparando il pagamento.'],
      pruefung: ['Stiamo verificando il pagamento', 'Può richiedere fino a un minuto. La preghiamo di lasciare aperta questa pagina e di non prenotare di nuovo.', 'La verifica richiede più tempo del solito. Una volta confermato il pagamento, riceverà la conferma via e-mail entro circa un\'ora. La preghiamo di non prenotare di nuovo.'],
      bank: ['Il pagamento non è ancora confermato', 'Se ha interrotto il pagamento presso la sua banca, può ricominciare. Se il pagamento risulta comunque autorizzato, ce ne accorgeremo e completeremo la prenotazione.'],
      abgebrochen: ['Il pagamento è stato interrotto', 'Non le è stato addebitato nulla. Se la sua banca ha riservato l\'importo, verrà sbloccato. Ora può prenotare di nuovo.'],
      gebucht: ['Pagamento riuscito, il suo appartamento è prenotato', 'Grazie. Riceverà la conferma via e-mail entro circa un\'ora.'],
      abgelehnt: ['Il pagamento è stato rifiutato', 'Non le è stato addebitato nulla. La preghiamo di provare con un\'altra carta o di scriverci per un altro metodo di pagamento.', 'Non le è stato addebitato nulla e non è stata effettuata alcuna prenotazione. La preghiamo di cercare di nuovo o di scriverci per un altro metodo di pagamento.', 'Non le è stato addebitato nulla e non è stata effettuata alcuna prenotazione. I suoi dati sono ancora qui: la preghiamo di provare con un\'altra carta o di scriverci per un altro metodo di pagamento.'],
      nicht_verfuegbar: ['L\'appartamento non è più disponibile', 'Non le è stato addebitato nulla, l\'importo riservato verrà sbloccato.'],
      klaerung: ['Stiamo completando la prenotazione', 'Pagamento ricevuto, la conferma seguirà via e-mail. La preghiamo di non prenotare di nuovo.'],
      geaendert: ['Questa offerta non è più attuale', 'Il prezzo o la disponibilità è cambiata, la preghiamo di cercare di nuovo. Non le è stato addebitato nulla.'],
      fehler: ['Non è stato possibile avviare il pagamento', 'Non le è stato addebitato nulla, la preghiamo di cercare di nuovo.'],
      knopf: { andere: 'Altro metodo di pagamento', nochmals: 'Usa un\'altra carta', pruefen: 'Verifica lo stato', abbrechen: 'Annulla e ricomincia', neu: 'Cerca di nuovo', wieder: 'Torna ai suoi dati', zu: 'Chiudi' },
      karte: 'Carta', nummer: 'Numero di prenotazione', agb: 'Si applicano le nostre condizioni generali.', datenschutz: 'Informativa sulla privacy', fragen: 'Domande? Siamo lieti di aiutarla:', impressum: 'Contatto', locale: 'it-IT',
      app: { bank: { 1: 'Se ha interrotto il pagamento nell\'app, può ricominciare. Se il pagamento risulta comunque autorizzato, ce ne accorgeremo e completeremo la prenotazione.' }, abgebrochen: { 1: 'Se ha comunque autorizzato il pagamento nell\'app, l\'importo le verrà restituito. Ora può prenotare di nuovo.' }, abgelehnt: { 1: 'Non le è stato addebitato nulla. La preghiamo di riprovare o di scegliere un altro metodo di pagamento.', 3: 'Non le è stato addebitato nulla e non è stata effettuata alcuna prenotazione. I suoi dati sono ancora qui: la preghiamo di riprovare o di scriverci per un altro metodo di pagamento.' }, nicht_verfuegbar: { 1: 'Non è stata effettuata alcuna prenotazione, l\'importo autorizzato le verrà restituito.' }, knopf: { nochmals: 'Scegli un altro metodo di pagamento' } }
    },
    ja: {
      zahlen: ['安全なお支払い', '合計金額 {betrag}。お支払いが完了した時点でご予約が成立します。', 'お支払いの準備をしています。'],
      pruefung: ['お支払いを確認しています', '最大1分ほどかかります。このページを開いたままにし、再度予約しないでください。', '確認に通常より時間がかかっています。お支払いが確認できましたら、約1時間以内に確認メールをお送りします。再度予約しないでください。'],
      bank: ['お支払いはまだ確認されていません', '銀行でのお支払いを中止された場合は、最初からやり直せます。お支払いがすでに承認されていた場合は、当方で確認し、ご予約を完了します。'],
      abgebrochen: ['お支払いは中止されました', '請求は発生していません。銀行が金額を確保している場合は、解除されます。今すぐ改めてご予約いただけます。'],
      gebucht: ['お支払いが完了し、アパートメントのご予約が確定しました', 'ありがとうございます。約1時間以内に確認メールをお送りします。'],
      abgelehnt: ['お支払いが承認されませんでした', '請求は発生していません。別のカードをお試しいただくか、他のお支払い方法についてお問い合わせください。', '請求は発生しておらず、ご予約も成立していません。もう一度検索いただくか、他のお支払い方法についてお問い合わせください。', '請求は発生しておらず、ご予約も成立していません。ご入力内容は残っています。別のカードをお試しいただくか、他のお支払い方法についてお問い合わせください。'],
      nicht_verfuegbar: ['このアパートメントはご利用いただけなくなりました', '請求は発生していません。確保された金額は解除されます。'],
      klaerung: ['ご予約の手続きを進めています', 'お支払いを受領しました。確認メールをお送りしますので、再度予約しないでください。'],
      geaendert: ['このプランは最新の内容ではありません', '料金または空室状況が変わりました。もう一度検索してください。請求は発生していません。'],
      fehler: ['お支払いを開始できませんでした', '請求は発生していません。もう一度検索してください。'],
      knopf: { andere: '他のお支払い方法', nochmals: '別のカードを使う', pruefen: '状況を確認する', abbrechen: '中止して最初からやり直す', neu: 'もう一度検索する', wieder: '入力内容に戻る', zu: '閉じる' },
      karte: 'カード', nummer: '予約番号', agb: '当社の利用規約が適用されます。', datenschutz: 'プライバシーポリシー', fragen: 'ご不明な点はお気軽にお問い合わせください：', impressum: 'お問い合わせ', locale: 'ja-JP',
      app: { bank: { 1: 'アプリでのお支払いを中止された場合は、最初からやり直せます。お支払いがすでに承認されていた場合は、当方で確認し、ご予約を完了します。' }, abgebrochen: { 1: 'アプリでお支払いを承認されていた場合、金額は返金されます。今すぐ改めてご予約いただけます。' }, abgelehnt: { 1: '請求は発生していません。もう一度お試しいただくか、他のお支払い方法をお選びください。', 3: '請求は発生しておらず、ご予約も成立していません。ご入力内容は残っています。もう一度お試しいただくか、他のお支払い方法についてお問い合わせください。' }, nicht_verfuegbar: { 1: 'ご予約は成立していません。承認された金額は返金されます。' }, knopf: { nochmals: '他のお支払い方法を選ぶ' } }
    },
    ko: {
      zahlen: ['안전한 결제', '총 금액 {betrag}. 결제가 완료되어야 예약이 성립됩니다.', '결제를 준비하고 있습니다.'],
      pruefung: ['결제를 확인하고 있습니다', '최대 1분 정도 걸릴 수 있습니다. 이 페이지를 열어 두고 다시 예약하지 마세요.', '확인이 평소보다 오래 걸리고 있습니다. 결제가 확인되면 약 1시간 이내에 확인 이메일을 보내드립니다. 다시 예약하지 마세요.'],
      bank: ['결제가 아직 확인되지 않았습니다', '은행에서 결제를 취소하셨다면 다시 시작할 수 있습니다. 결제가 이미 승인된 경우에는 저희가 확인하여 예약을 완료합니다.'],
      abgebrochen: ['결제가 취소되었습니다', '청구된 금액이 없습니다. 은행에서 금액을 보류한 경우 해제됩니다. 지금 다시 예약할 수 있습니다.'],
      gebucht: ['결제가 완료되어 아파트먼트가 예약되었습니다', '감사합니다. 약 1시간 이내에 확인 이메일을 보내드립니다.'],
      abgelehnt: ['결제가 거절되었습니다', '청구된 금액이 없습니다. 다른 카드로 시도하시거나 다른 결제 방법을 문의해 주세요.', '청구된 금액이 없으며 예약도 이루어지지 않았습니다. 다시 검색하시거나 다른 결제 방법을 문의해 주세요.', '청구된 금액이 없으며 예약도 이루어지지 않았습니다. 입력하신 정보는 그대로 있습니다. 다른 카드로 시도하시거나 다른 결제 방법을 문의해 주세요.'],
      nicht_verfuegbar: ['이 아파트먼트는 더 이상 이용할 수 없습니다', '청구된 금액이 없으며, 보류된 금액은 해제됩니다.'],
      klaerung: ['예약을 완료하고 있습니다', '결제가 접수되었습니다. 확인 이메일을 보내드리니 다시 예약하지 마세요.'],
      geaendert: ['이 상품은 최신 정보가 아닙니다', '요금 또는 예약 가능 여부가 변경되었습니다. 다시 검색해 주세요. 청구된 금액이 없습니다.'],
      fehler: ['결제를 시작할 수 없습니다', '청구된 금액이 없습니다. 다시 검색해 주세요.'],
      knopf: { andere: '다른 결제 방법', nochmals: '다른 카드 사용', pruefen: '상태 확인', abbrechen: '취소하고 다시 시작', neu: '다시 검색', wieder: '입력한 정보로 돌아가기', zu: '닫기' },
      karte: '카드', nummer: '예약 번호', agb: '당사 이용약관이 적용됩니다.', datenschutz: '개인정보 처리방침', fragen: '궁금한 점이 있으신가요? 기꺼이 도와드리겠습니다:', impressum: '연락처', locale: 'ko-KR',
      app: { bank: { 1: '앱에서 결제를 취소하셨다면 다시 시작할 수 있습니다. 결제가 이미 승인된 경우에는 저희가 확인하여 예약을 완료합니다.' }, abgebrochen: { 1: '앱에서 결제를 승인하신 경우 금액은 환불됩니다. 지금 다시 예약할 수 있습니다.' }, abgelehnt: { 1: '청구된 금액이 없습니다. 다시 시도하시거나 다른 결제 방법을 선택해 주세요.', 3: '청구된 금액이 없으며 예약도 이루어지지 않았습니다. 입력하신 정보는 그대로 있습니다. 다시 시도하시거나 다른 결제 방법을 문의해 주세요.' }, nicht_verfuegbar: { 1: '예약이 이루어지지 않았으며, 승인된 금액은 환불됩니다.' }, knopf: { nochmals: '다른 결제 방법 선택' } }
    },
    zh: {
      zahlen: ['安全付款', '总金额 {betrag}。付款成功后，您的预订才会生效。', '正在准备付款。'],
      pruefung: ['正在确认您的付款', '最多可能需要一分钟。请保持此页面打开，不要重复预订。', '确认时间比平时长。付款确认后，您将在大约一小时内收到确认邮件。请不要重复预订。'],
      bank: ['您的付款尚未确认', '如果您已在银行取消付款，可以重新开始。如果付款实际上已获批准，我们会识别并完成您的预订。'],
      abgebrochen: ['付款已取消', '您未被扣款。如果银行已预留该金额，将会解除。您现在可以重新预订。'],
      gebucht: ['付款成功，您的公寓已预订', '谢谢。您将在大约一小时内收到确认邮件。'],
      abgelehnt: ['付款被拒绝', '您未被扣款。请尝试使用其他银行卡，或联系我们以使用其他付款方式。', '您未被扣款，也未生成预订。请重新搜索，或联系我们以使用其他付款方式。', '您未被扣款，也未生成预订。您填写的信息仍然保留：请尝试使用其他银行卡，或联系我们以使用其他付款方式。'],
      nicht_verfuegbar: ['该公寓已无法预订', '您未被扣款，预留的金额将会解除。'],
      klaerung: ['我们正在完成您的预订', '付款已收到，确认信息将通过电子邮件发送，请不要重复预订。'],
      geaendert: ['此优惠已不是最新信息', '价格或可订情况已发生变化，请重新搜索。您未被扣款。'],
      fehler: ['无法开始付款', '您未被扣款，请重新搜索。'],
      knopf: { andere: '其他付款方式', nochmals: '使用其他银行卡', pruefen: '查看状态', abbrechen: '取消并重新开始', neu: '重新搜索', wieder: '返回您填写的信息', zu: '关闭' },
      karte: '银行卡', nummer: '预订编号', agb: '适用我们的预订条款。', datenschutz: '隐私政策', fragen: '有疑问？我们乐意为您提供帮助：', impressum: '联系方式', locale: 'zh-CN',
      app: { bank: { 1: '如果您已在应用中取消付款，可以重新开始。如果付款实际上已获批准，我们会识别并完成您的预订。' }, abgebrochen: { 1: '如果您在应用中仍批准了付款，该金额将退还给您。您现在可以重新预订。' }, abgelehnt: { 1: '您未被扣款。请重试或选择其他付款方式。', 3: '您未被扣款，也未生成预订。您填写的信息仍然保留：请重试，或联系我们以使用其他付款方式。' }, nicht_verfuegbar: { 1: '未生成预订，已批准的金额将退还给您。' }, knopf: { nochmals: '选择其他付款方式' } }
    }
  },
  mitKurtaxe: function (betrag) {
    var haus = this, neu = {}, texte = JSON.parse(JSON.stringify(haus.texte));
    Object.keys(haus).forEach(function (k) { neu[k] = haus[k]; });
    if (betrag) {
      Object.keys(texte).forEach(function (l) {
        var satz = (texte[l].zahlen || window.amZahlungDrin.TEXTE[l].zahlen)[1];
        texte[l].zahlen = texte[l].zahlen || {};
        texte[l].zahlen[1] = satz + (/^(ja|zh)$/.test(l) ? '' : ' ') + haus.kurtaxe[l].replace('{kurtaxe}', betrag);
      });
    }
    neu.texte = texte;
    return neu;
  }
};
