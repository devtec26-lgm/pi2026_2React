import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './compraOnline.css';

const produtos = [
    { id: 1, nome: 'Smartphone Pro', preco: 2499, icone: '📱' },
    { id: 2, nome: 'Fone de Ouvido Bluetooth', preco: 299.9, icone: '🎧' },
    { id: 3, nome: 'Relógio Inteligente', preco: 550, icone: '⌚' },
    { id: 4, nome: 'Carregador Rápido', preco: 89.9, icone: '🔌' },
];

const CHAVE_PIX = 'simulador@app.com.br';
const SCRIPTS = {
    qrcode: 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
    barcode: 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js',
};
const scriptPromises = new Map();

function carregarScript(src) {
    if (!scriptPromises.has(src)) {
        scriptPromises.set(src, new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.async = true;
            script.onload = resolve;
            script.onerror = () => {
                scriptPromises.delete(src);
                reject(new Error(`Não foi possível carregar ${src}`));
            };
            document.head.appendChild(script);
        }));
    }

    return scriptPromises.get(src);
}

function formatarMoeda(valor) {
    return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function campoPix(id, valor) {
    return `${id}${String(valor.length).padStart(2, '0')}${valor}`;
}

function calcularCrc16(texto) {
    let crc = 0xffff;

    for (const caractere of texto) {
        crc ^= caractere.charCodeAt(0) << 8;
        for (let bit = 0; bit < 8; bit += 1) {
            crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
        }
        crc &= 0xffff;
    }

    return crc.toString(16).toUpperCase().padStart(4, '0');
}

function criarPayloadPix(valor) {
    const contaPix = campoPix('00', 'BR.GOV.BCB.PIX') + campoPix('01', CHAVE_PIX);
    const dadosAdicionais = campoPix('05', '***');
    const campos = [
        campoPix('00', '01'),
        campoPix('26', contaPix),
        campoPix('52', '0000'),
        campoPix('53', '986'),
        campoPix('54', valor.toFixed(2)),
        campoPix('58', 'BR'),
        campoPix('59', 'SIMULADOR'),
        campoPix('60', 'SAO PAULO'),
        campoPix('62', dadosAdicionais),
    ].join('') + '6304';

    return campos + calcularCrc16(campos);
}

function calcularDigitoModulo11(numero) {
    let peso = 2;
    let soma = 0;

    for (let indice = numero.length - 1; indice >= 0; indice -= 1) {
        soma += Number(numero[indice]) * peso;
        peso = peso === 9 ? 2 : peso + 1;
    }

    const digito = 11 - (soma % 11);
    return digito === 0 || digito === 10 || digito === 11 ? 1 : digito;
}

function calcularDigitoModulo10(numero) {
    let peso = 2;
    let soma = 0;

    for (let indice = numero.length - 1; indice >= 0; indice -= 1) {
        const produto = Number(numero[indice]) * peso;
        soma += Math.floor(produto / 10) + (produto % 10);
        peso = peso === 2 ? 1 : 2;
    }

    return (10 - (soma % 10)) % 10;
}

function criarCodigoBarrasBoleto(valor) {
    const valorEmCentavos = Math.round(valor * 100);
    const valorFormatado = String(valorEmCentavos).padStart(10, '0');
    const campoLivre = '0000000000000000000000000';
    const semDigitoGeral = `9999${'1000'}${valorFormatado}${campoLivre}`;
    const digitoGeral = calcularDigitoModulo11(semDigitoGeral);
    const codigo = `${semDigitoGeral.slice(0, 4)}${digitoGeral}${semDigitoGeral.slice(4)}`;
    const campo1 = `${codigo.slice(0, 4)}${codigo.slice(19, 24)}`;
    const campo2 = codigo.slice(24, 34);
    const campo3 = codigo.slice(34, 44);
    const linhaDigitavel = [
        `${campo1.slice(0, 5)}.${campo1.slice(5)}${calcularDigitoModulo10(campo1)}`,
        `${campo2.slice(0, 5)}.${campo2.slice(5)}${calcularDigitoModulo10(campo2)}`,
        `${campo3.slice(0, 5)}.${campo3.slice(5)}${calcularDigitoModulo10(campo3)}`,
        String(digitoGeral),
        codigo.slice(5, 19),
    ].join(' ');

    return { codigo, linhaDigitavel };
}

function CompraOnline() {
    const [carrinho, setCarrinho] = useState([]);
    const [formaPagamento, setFormaPagamento] = useState('pix');
    const [valorPagamento, setValorPagamento] = useState(0);
    const [painelPagamento, setPainelPagamento] = useState('');
    const [statusCompra, setStatusCompra] = useState(null);
    const [feedbackPix, setFeedbackPix] = useState('');
    const [feedbackBoleto, setFeedbackBoleto] = useState('');
    const [feedbackCartao, setFeedbackCartao] = useState('');
    const [linhaDigitavel, setLinhaDigitavel] = useState('');
    const qrcodeRef = useRef(null);
    const codigoBarrasRef = useRef(null);
    const formularioCartaoRef = useRef(null);
    const total = carrinho.reduce((soma, item) => soma + item.preco, 0);

    useEffect(() => {
        if (painelPagamento !== 'pix') return undefined;

        let ativo = true;
        if (qrcodeRef.current) qrcodeRef.current.replaceChildren();

        carregarScript(SCRIPTS.qrcode)
            .then(() => {
                if (!ativo || !qrcodeRef.current) return;
                if (typeof window.QRCode !== 'function') {
                    throw new Error('O gerador de QR Code não está disponível.');
                }

                new window.QRCode(qrcodeRef.current, {
                    text: criarPayloadPix(valorPagamento),
                    width: 200,
                    height: 200,
                    correctLevel: window.QRCode.CorrectLevel.M,
                });
            })
            .catch((erro) => {
                console.error('Erro ao gerar o QR Code Pix:', erro);
                if (ativo) {
                    setFeedbackPix('Não foi possível carregar o QR Code. Você ainda pode copiar a chave Pix.');
                }
            });

        return () => {
            ativo = false;
        };
    }, [painelPagamento, valorPagamento]);

    useEffect(() => {
        if (painelPagamento !== 'boleto') return undefined;

        let ativo = true;
        const boleto = criarCodigoBarrasBoleto(valorPagamento);
        if (codigoBarrasRef.current) codigoBarrasRef.current.replaceChildren();

        carregarScript(SCRIPTS.barcode)
            .then(() => {
                if (!ativo || !codigoBarrasRef.current) return;
                if (typeof window.JsBarcode !== 'function') {
                    throw new Error('O gerador do código de barras não está disponível.');
                }

                window.JsBarcode(codigoBarrasRef.current, boleto.codigo, {
                    format: 'ITF',
                    lineColor: '#000000',
                    width: 2,
                    height: 80,
                    displayValue: false,
                    margin: 8,
                });
            })
            .catch((erro) => {
                console.error('Erro ao gerar o código de barras do boleto:', erro);
                if (ativo) {
                    setFeedbackBoleto('Não foi possível carregar o código de barras. Você ainda pode copiar a linha digitável.');
                }
            });

        return () => {
            ativo = false;
        };
    }, [painelPagamento, valorPagamento]);

    function esconderPagamentos() {
        setPainelPagamento('');
        setStatusCompra(null);
        setFeedbackPix('');
        setFeedbackBoleto('');
        setFeedbackCartao('');
    }

    function adicionarAoCarrinho(produto) {
        setCarrinho((itens) => [...itens, produto]);
        esconderPagamentos();
    }

    function removerDoCarrinho(indice) {
        setCarrinho((itens) => itens.filter((_, itemIndice) => itemIndice !== indice));
        esconderPagamentos();
    }

    function finalizarPedido() {
        setValorPagamento(total);
        setFeedbackPix('');
        setFeedbackBoleto('');
        setFeedbackCartao('');

        if (formaPagamento === 'pix') {
            setStatusCompra({
                tipo: 'aguardando',
                mensagem: `⏳ Pedido gerado! Aguardando pagamento via Pix no valor de ${formatarMoeda(total)}.`,
            });
            setPainelPagamento('pix');
        } else if (formaPagamento === 'boleto') {
            setLinhaDigitavel(criarCodigoBarrasBoleto(total).linhaDigitavel);
            setStatusCompra({
                tipo: 'aguardando',
                mensagem: `🧾 Boleto de demonstração gerado no valor de ${formatarMoeda(total)}.`,
            });
            setPainelPagamento('boleto');
            setCarrinho([]);
        } else {
            setStatusCompra({
                tipo: 'aguardando',
                mensagem: `💳 Informe os dados fictícios do cartão para simular o pagamento de ${formatarMoeda(total)}.`,
            });
            setPainelPagamento('cartao');
            formularioCartaoRef.current?.reset();
        }
    }

    function simularPagamentoCartao(event) {
        event.preventDefault();
        const formulario = event.currentTarget;
        const numeroCartao = formulario.elements.numeroCartao;
        const digitosCartao = numeroCartao.value.replace(/\D/g, '');
        numeroCartao.setCustomValidity(
            digitosCartao.length === 16 ? '' : 'Informe exatamente 16 dígitos fictícios.',
        );

        if (!formulario.reportValidity()) {
            setFeedbackCartao('Confira os campos destacados e use apenas informações fictícias.');
            return;
        }

        const parcelas = formulario.elements.parcelasCartao.value;
        setStatusCompra({
            tipo: 'pago',
            mensagem: `✅ Pagamento de demonstração aprovado em ${parcelas}x. Nenhum dado de cartão foi enviado.`,
        });
        setPainelPagamento('');
        setCarrinho([]);
        formulario.reset();
    }

    async function copiarTexto(texto, setFeedback, mensagemSucesso, campoRef) {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(texto);
            } else if (campoRef?.current) {
                campoRef.current.focus();
                campoRef.current.select();
                if (!document.execCommand('copy')) {
                    throw new Error('O navegador não conseguiu copiar o texto.');
                }
            } else {
                throw new Error('A cópia não está disponível neste navegador.');
            }
            setFeedback(mensagemSucesso);
        } catch (erro) {
            console.error('Erro ao copiar texto:', erro);
            setFeedback('Não foi possível copiar. Selecione o texto acima e copie manualmente.');
        }
    }

    function confirmarPagamentoPix() {
        setStatusCompra({
            tipo: 'pago',
            mensagem: '🎉 Pagamento confirmado! Obrigado pela sua compra. Seu Pix foi aprovado.',
        });
        setPainelPagamento('');
        setCarrinho([]);
    }

    function alterarFormaPagamento(event) {
        setFormaPagamento(event.target.value);
        esconderPagamentos();
    }

    return (
        <main className="compra-online-page">
            <div className="ecommerce-container">
                <section className="vitrine" aria-labelledby="titulo-vitrine">
                    <h1 id="titulo-vitrine">🛒 Vitrine de Produtos</h1>
                    <Link className="compra-voltar" to="/simuladores">Voltar aos simuladores</Link>
                    <div className="produtos-grid">
                        {produtos.map((produto) => (
                            <article className="produto-card" key={produto.id}>
                                <div className="produto-img" aria-hidden="true">{produto.icone}</div>
                                <div className="produto-nome">{produto.nome}</div>
                                <div className="produto-preco">{formatarMoeda(produto.preco)}</div>
                                <button className="btn" type="button" onClick={() => adicionarAoCarrinho(produto)}>
                                    Adicionar
                                </button>
                            </article>
                        ))}
                    </div>
                </section>

                <section className="carrinho-checkout" aria-labelledby="titulo-carrinho">
                    <h2 id="titulo-carrinho">🛍️ Seu Carrinho</h2>
                    {carrinho.length === 0 ? (
                        <p className="carrinho-vazio">O carrinho está vazio</p>
                    ) : (
                        <ul className="lista-carrinho">
                            {carrinho.map((item, indice) => (
                                <li className="item-carrinho" key={`${item.id}-${indice}`}>
                                    <div className="item-carrinho-detalhes">
                                        <span>{item.icone} {item.nome}</span>
                                        <strong>{formatarMoeda(item.preco)}</strong>
                                    </div>
                                    <button
                                        className="btn btn-remover"
                                        type="button"
                                        aria-label={`Remover ${item.nome} do carrinho`}
                                        onClick={() => removerDoCarrinho(indice)}
                                    >
                                        Remover
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}

                    <div className="total-box">
                        <span>Total:</span>
                        <span>{formatarMoeda(total)}</span>
                    </div>

                    {carrinho.length > 0 && (
                        <div className="checkout-form">
                            <h3>💳 Forma de Pagamento</h3>
                            <label className="sr-only" htmlFor="formaPagamento">Forma de pagamento</label>
                            <select id="formaPagamento" value={formaPagamento} onChange={alterarFormaPagamento}>
                                <option value="pix">Pix (confirmação simulada)</option>
                                <option value="boleto">Boleto Bancário (1 a 2 dias úteis)</option>
                                <option value="cartao">Cartão de Crédito</option>
                            </select>
                            <button className="btn btn-sucesso" type="button" onClick={finalizarPedido}>
                                Finalizar Compra
                            </button>
                        </div>
                    )}

                    {statusCompra && (
                        <div className={`status-compra ${statusCompra.tipo}`} role="status">
                            {statusCompra.mensagem}
                        </div>
                    )}

                    {painelPagamento === 'pix' && (
                        <section className="pix-pagamento" aria-labelledby="tituloPix">
                            <h3 id="tituloPix">Pague com Pix</h3>
                            <p>Escaneie o QR Code pelo aplicativo do seu banco:</p>
                            <div ref={qrcodeRef} className="qrcode-pix" role="img" aria-label="QR Code do pagamento Pix" />
                            <label htmlFor="chavePix">Ou copie e cole esta chave Pix:</label>
                            <input id="chavePix" type="text" value={CHAVE_PIX} readOnly />
                            <button
                                className="btn"
                                type="button"
                                onClick={() => copiarTexto(
                                    CHAVE_PIX,
                                    setFeedbackPix,
                                    'Chave Pix copiada. Cole-a no aplicativo do seu banco.',
                                    { current: document.getElementById('chavePix') },
                                )}
                            >
                                Copiar chave Pix
                            </button>
                            <p>Chave de demonstração: use apenas para testar este fluxo; não faça pagamentos reais.</p>
                            <p className="pix-feedback" aria-live="polite">{feedbackPix}</p>
                            <button className="btn btn-confirmar-pix" type="button" onClick={confirmarPagamentoPix}>
                                Simular pagamento recebido
                            </button>
                        </section>
                    )}

                    {painelPagamento === 'boleto' && (
                        <section className="boleto-pagamento" aria-labelledby="tituloBoleto">
                            <h3 id="tituloBoleto">Boleto de demonstração</h3>
                            <p>Use o código de barras ou copie a linha digitável:</p>
                            <svg
                                ref={codigoBarrasRef}
                                className="codigo-barras-boleto"
                                role="img"
                                aria-label="Código de barras do boleto de demonstração"
                            />
                            <label htmlFor="linhaDigitavelBoleto">Linha digitável:</label>
                            <input id="linhaDigitavelBoleto" type="text" value={linhaDigitavel} readOnly />
                            <button
                                className="btn"
                                type="button"
                                onClick={() => copiarTexto(
                                    linhaDigitavel,
                                    setFeedbackBoleto,
                                    'Linha digitável copiada.',
                                    { current: document.getElementById('linhaDigitavelBoleto') },
                                )}
                            >
                                Copiar linha digitável
                            </button>
                            <p className="boleto-feedback" aria-live="polite">{feedbackBoleto}</p>
                            <p>Este boleto é apenas para demonstração. Não faça pagamentos reais.</p>
                        </section>
                    )}

                    {painelPagamento === 'cartao' && (
                        <section className="cartao-pagamento" aria-labelledby="tituloCartao">
                            <h3 id="tituloCartao">Pagamento com cartão de crédito</h3>
                            <p className="cartao-aviso">Preencha somente com dados fictícios. Nada será enviado ou armazenado.</p>
                            <form
                                ref={formularioCartaoRef}
                                onSubmit={simularPagamentoCartao}
                                autoComplete="off"
                            >
                                <label htmlFor="nomeTitular">Nome impresso no cartão</label>
                                <input
                                    id="nomeTitular"
                                    name="nomeTitular"
                                    type="text"
                                    minLength="3"
                                    maxLength="60"
                                    placeholder="Ex.: Cliente de Demonstração"
                                    required
                                />

                                <label htmlFor="numeroCartao">Número do cartão</label>
                                <input
                                    id="numeroCartao"
                                    name="numeroCartao"
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9 ]{16,19}"
                                    maxLength="19"
                                    placeholder="0000 0000 0000 0000"
                                    required
                                />

                                <div className="cartao-campos-duplos">
                                    <div>
                                        <label htmlFor="validadeCartao">Validade (MM/AA)</label>
                                        <input
                                            id="validadeCartao"
                                            name="validadeCartao"
                                            type="text"
                                            inputMode="numeric"
                                            pattern="(0[1-9]|1[0-2])/[0-9]{2}"
                                            maxLength="5"
                                            placeholder="12/30"
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="cvvCartao">Código de segurança</label>
                                        <input
                                            id="cvvCartao"
                                            name="cvvCartao"
                                            type="password"
                                            inputMode="numeric"
                                            pattern="[0-9]{3,4}"
                                            minLength="3"
                                            maxLength="4"
                                            placeholder="123"
                                            required
                                        />
                                    </div>
                                </div>

                                <label htmlFor="parcelasCartao">Parcelas</label>
                                <select id="parcelasCartao" name="parcelasCartao">
                                    <option value="1">1x sem juros</option>
                                    <option value="2">2x sem juros</option>
                                    <option value="3">3x sem juros</option>
                                    <option value="6">6x sem juros</option>
                                </select>
                                <p className="cartao-feedback" aria-live="polite">{feedbackCartao}</p>
                                <button className="btn btn-sucesso" type="submit">Simular pagamento</button>
                            </form>
                        </section>
                    )}
                </section>
            </div>
        </main>
    );
}

export default CompraOnline;
