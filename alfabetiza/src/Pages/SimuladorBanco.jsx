import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './simuladorBanco.css';

const LIMITE_DIARIO = 1000;
const STORAGE_KEY = 'devbank_v3';
const EXEMPLOS_CHAVE_PIX = {
    'E-mail': { type: 'email', value: 'marina.oliveira@example.invalid' },
    Celular: { type: 'tel', value: '+55 (00) 00000-0000' },
    CPF: { type: 'text', value: '000.000.000-00' },
};

function criarBancoInicial() {
    return {
        saldo: 3200,
        transacoes: [],
        gastoHoje: 0,
        dataReferencia: new Date().toLocaleDateString(),
    };
}

function carregarBanco() {
    const salvo = localStorage.getItem(STORAGE_KEY);
    let banco = salvo ? JSON.parse(salvo) : criarBancoInicial();
    const hoje = new Date().toLocaleDateString();

    if (banco.dataReferencia !== hoje) {
        banco = { ...banco, gastoHoje: 0, dataReferencia: hoje };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(banco));
    }

    return banco;
}

function formatarMoeda(valor) {
    return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarDataISO(data) {
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, '0');
    const dia = String(data.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function validarValor(valor, banco, checarSaldo, checarLimite = false) {
    if (!Number.isFinite(valor) || valor <= 0) {
        window.alert('Valor inválido');
        return false;
    }
    if (checarSaldo && valor > banco.saldo) {
        window.alert('Saldo insuficiente');
        return false;
    }
    if (checarLimite && banco.gastoHoje + valor > LIMITE_DIARIO) {
        window.alert('Limite diário excedido!');
        return false;
    }
    return true;
}

function ModalCabecalho({ titulo, subtitulo, onClose, rotuloFechar = 'Fechar' }) {
    return (
        <div className="pix-modal-header">
            <div>
                <h2>{titulo}</h2>
                <p>{subtitulo}</p>
            </div>
            <button className="pix-close" type="button" aria-label={rotuloFechar} onClick={onClose}>
                ×
            </button>
        </div>
    );
}

function Progresso({ etapa }) {
    return (
        <div className="pix-progress" aria-hidden="true">
            <span className={etapa === 1 ? 'active' : ''} />
            <span className={etapa === 2 ? 'active' : ''} />
        </div>
    );
}

function SimuladorBanco() {
    const [banco, setBanco] = useState(carregarBanco);
    const [filtro, setFiltro] = useState('todos');
    const [modal, setModal] = useState(null);
    const [etapaPix, setEtapaPix] = useState(1);
    const [agendarPix, setAgendarPix] = useState(false);
    const [dataMinima] = useState(() => formatarDataISO(new Date()));
    const [pix, setPix] = useState({
        tipoChave: 'E-mail',
        chave: EXEMPLOS_CHAVE_PIX['E-mail'].value,
        valor: '125.50',
        descricao: 'Compra de material de estudo',
        data: '',
    });
    const [operacao, setOperacao] = useState(null);
    const [carregando, setCarregando] = useState(false);
    const [mensagemCarregamento, setMensagemCarregamento] = useState('Validando código...');
    const [qrStatus, setQrStatus] = useState('');
    const pixDialog = useRef(null);
    const operacaoDialog = useRef(null);
    const qrDialog = useRef(null);
    const videoQr = useRef(null);
    const cameraStream = useRef(null);
    const qrDetector = useRef(null);
    const qrFrame = useRef(null);
    const qrRequest = useRef(0);

    function pararCameraQr() {
        qrRequest.current += 1;
        if (qrFrame.current !== null) window.cancelAnimationFrame(qrFrame.current);
        qrFrame.current = null;
        qrDetector.current = null;
        if (cameraStream.current) {
            cameraStream.current.getTracks().forEach((track) => track.stop());
            cameraStream.current = null;
        }
        if (videoQr.current) videoQr.current.srcObject = null;
    }

    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(banco));
    }, [banco]);

    useEffect(() => {
        const dialog = modal === 'pix'
            ? pixDialog.current
            : modal === 'operation'
                ? operacaoDialog.current
                : modal === 'qr'
                    ? qrDialog.current
                    : null;

        if (dialog && !dialog.open) dialog.showModal();
    }, [modal]);

    useEffect(() => {
        const tituloAnterior = document.title;
        document.title = 'DevBank Ultra | Simulador';
        return () => {
            document.title = tituloAnterior;
        };
    }, []);

    useEffect(() => () => pararCameraQr(), []);

    function atualizarBanco(atualizar) {
        setBanco((anterior) => (typeof atualizar === 'function' ? atualizar(anterior) : atualizar));
    }

    function abrirPix(agendado = false) {
        const hoje = new Date();
        const dataInicial = new Date(hoje);
        dataInicial.setDate(dataInicial.getDate() + 1);
        setAgendarPix(agendado);
        setEtapaPix(1);
        setPix({
            tipoChave: 'E-mail',
            chave: EXEMPLOS_CHAVE_PIX['E-mail'].value,
            valor: '125.50',
            descricao: 'Compra de material de estudo',
            data: formatarDataISO(dataInicial),
        });
        setModal('pix');
    }

    function atualizarPix(campo, valor) {
        setPix((anterior) => ({ ...anterior, [campo]: valor }));
    }

    function alterarTipoChave(event) {
        const tipoChave = event.target.value;
        setPix((anterior) => ({
            ...anterior,
            tipoChave,
            chave: EXEMPLOS_CHAVE_PIX[tipoChave].value,
        }));
    }

    function prepararPix(event) {
        event.preventDefault();
        const valor = Number(pix.valor);
        if (!validarValor(valor, banco, !agendarPix, !agendarPix)) return;
        if (agendarPix && !pix.data) {
            window.alert('Informe a data do agendamento.');
            return;
        }
        setEtapaPix(2);
    }

    async function confirmarPix() {
        const valor = Number(pix.valor);
        if (!validarValor(valor, banco, !agendarPix, !agendarPix)) {
            setEtapaPix(1);
            return;
        }

        setModal(null);
        setMensagemCarregamento(agendarPix ? 'Agendando Pix simulado...' : 'Confirmando Pix simulado...');
        setCarregando(true);
        await new Promise((resolve) => window.setTimeout(resolve, 1500));

        const data = agendarPix
            ? pix.data.split('-').reverse().join('/')
            : new Date().toLocaleString('pt-BR');
        atualizarBanco((anterior) => ({
            ...anterior,
            saldo: agendarPix ? anterior.saldo : anterior.saldo - valor,
            gastoHoje: agendarPix ? anterior.gastoHoje : anterior.gastoHoje + valor,
            transacoes: [
                ...anterior.transacoes,
                {
                    titulo: 'PIX para Marina Oliveira',
                    valor,
                    tipo: 'saida',
                    status: agendarPix ? 'agendado' : 'concluido',
                    data,
                },
            ],
        }));
        setCarregando(false);
        window.alert(agendarPix
            ? 'Pix fictício agendado. Nenhum dinheiro real será transferido.'
            : 'Pix simulado concluído. Nenhum dinheiro real foi transferido.');
    }

    function voltarPix() {
        setEtapaPix(1);
    }

    function abrirOperacao(tipo, dadosQr = null) {
        const valoresIniciais = {
            boleto: { codigo: '0'.repeat(47), beneficiario: 'Instituto Aprender (fictício)', valor: '89.90' },
            deposito: { local: 'Caixa eletrônico de treinamento', valor: '300.00', descricao: 'Depósito para exercício' },
            saque: { conta: 'Conta principal de treinamento', local: 'Caixa eletrônico de treinamento', valor: '100.00' },
            qrcode: {
                estabelecimento: dadosQr?.estabelecimento ?? '',
                valor: dadosQr ? dadosQr.valor.toFixed(2) : '',
            },
        };

        if (!valoresIniciais[tipo]) throw new Error(`Tipo de operação desconhecido: ${tipo}`);
        setOperacao({ tipo, etapa: 1, campos: valoresIniciais[tipo], detalhes: [] });
        setModal('operation');
    }

    function atualizarCampoOperacao(campo, valor) {
        setOperacao((anterior) => ({
            ...anterior,
            campos: { ...anterior.campos, [campo]: valor },
        }));
    }

    function prepararOperacao(event) {
        event.preventDefault();
        if (!operacao) return;

        const { tipo, campos } = operacao;
        const valor = Number(campos.valor);
        let detalhes;

        if (tipo === 'boleto') {
            const codigo = campos.codigo.trim();
            if (!/^\d{47,48}$/.test(codigo)) {
                window.alert('O código de treinamento deve conter 47 ou 48 números.');
                return;
            }
            if (!validarValor(valor, banco, true)) return;
            detalhes = [
                ['Beneficiário', campos.beneficiario],
                ['Código', `${codigo.length} dígitos de demonstração`],
                ['Valor', formatarMoeda(valor)],
            ];
        } else if (tipo === 'deposito') {
            if (!validarValor(valor, banco, false)) return;
            detalhes = [
                ['Destino', 'Conta principal de treinamento'],
                ['Local', campos.local],
                ['Observação', campos.descricao.trim() || 'Sem observação'],
                ['Valor', formatarMoeda(valor)],
            ];
        } else if (tipo === 'saque') {
            if (!validarValor(valor, banco, true)) return;
            detalhes = [
                ['Conta', campos.conta],
                ['Local', campos.local],
                ['Valor', formatarMoeda(valor)],
            ];
        } else {
            if (!validarValor(valor, banco, true, true)) return;
            detalhes = [
                ['Estabelecimento', campos.estabelecimento],
                ['Origem', 'Conta principal de treinamento'],
                ['Valor', formatarMoeda(valor)],
            ];
        }

        setOperacao((anterior) => ({ ...anterior, etapa: 2, detalhes }));
    }

    function voltarOperacao() {
        setOperacao((anterior) => ({ ...anterior, etapa: 1 }));
    }

    async function confirmarOperacao() {
        if (!operacao) return;
        const { tipo, campos } = operacao;
        const valor = Number(campos.valor);

        if (tipo === 'boleto' || tipo === 'saque') {
            if (!validarValor(valor, banco, true)) {
                voltarOperacao();
                return;
            }
        } else if (tipo === 'qrcode' && !validarValor(valor, banco, true, true)) {
            voltarOperacao();
            return;
        }

        setModal(null);
        setMensagemCarregamento('Processando operação de treinamento...');
        setCarregando(true);
        await new Promise((resolve) => window.setTimeout(resolve, 1500));

        const titulos = {
            boleto: 'Boleto para Instituto Aprender',
            deposito: 'Depósito em dinheiro',
            saque: 'Saque no caixa',
            qrcode: `QR Code - ${campos.estabelecimento}`,
        };
        atualizarBanco((anterior) => ({
            ...anterior,
            saldo: tipo === 'deposito' ? anterior.saldo + valor : anterior.saldo - valor,
            gastoHoje: tipo === 'qrcode' ? anterior.gastoHoje + valor : anterior.gastoHoje,
            transacoes: [
                ...anterior.transacoes,
                {
                    titulo: titulos[tipo],
                    valor,
                    tipo: tipo === 'deposito' ? 'deposito' : 'saida',
                    status: 'concluido',
                    data: new Date().toLocaleString('pt-BR'),
                },
            ],
        }));
        setOperacao(null);
        setCarregando(false);
        window.alert('Operação simulada concluída. Nenhum dinheiro real foi movimentado.');
    }

    function cancelarAgendamento(indice) {
        if (!window.confirm('Deseja cancelar este agendamento?')) return;
        atualizarBanco((anterior) => ({
            ...anterior,
            transacoes: anterior.transacoes.filter((_, itemIndice) => itemIndice !== indice),
        }));
        window.alert('Agendamento removido.');
    }

    function resetarBanco() {
        if (!window.confirm('Apagar histórico e resetar saldo?')) return;
        const inicial = criarBancoInicial();
        localStorage.removeItem(STORAGE_KEY);
        setBanco(inicial);
        setFiltro('todos');
    }

    function interpretarQrDemo(conteudo) {
        const partes = conteudo.split('|');
        if (partes.length !== 3 || partes[0] !== 'DEVPIX' || !/^\d+(?:\.\d{1,2})?$/.test(partes[2])) {
            return null;
        }

        const estabelecimento = partes[1].trim();
        const valor = Number(partes[2]);
        if (!estabelecimento || estabelecimento.length > 80 || !Number.isFinite(valor) || valor <= 0) return null;
        return { estabelecimento, valor };
    }

    function fecharLeitorQr() {
        pararCameraQr();
        setModal(null);
    }

    async function iniciarCameraQr() {
        pararCameraQr();
        const requisicaoAtual = qrRequest.current;
        setQrStatus('Solicitando acesso à câmera...');

        if (!navigator.mediaDevices?.getUserMedia) {
            setQrStatus('Este navegador não disponibiliza a câmera. Você ainda pode usar o exemplo fictício.');
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' } },
                audio: false,
            });
            if (requisicaoAtual !== qrRequest.current) {
                stream.getTracks().forEach((track) => track.stop());
                return;
            }

            cameraStream.current = stream;
            videoQr.current.srcObject = stream;
            await videoQr.current.play();

            if (typeof window.BarcodeDetector !== 'function') {
                setQrStatus('Câmera ativa. A leitura automática de QR não está disponível neste navegador; use o exemplo fictício.');
                return;
            }

            try {
                qrDetector.current = new window.BarcodeDetector({ formats: ['qr_code'] });
                setQrStatus('Aponte a câmera para um QR de treino no formato DEVPIX|Estabelecimento|valor.');

                const lerQr = async () => {
                    if (requisicaoAtual !== qrRequest.current || !qrDetector.current || !cameraStream.current) return;
                    try {
                        const codigos = await qrDetector.current.detect(videoQr.current);
                        if (requisicaoAtual !== qrRequest.current || !cameraStream.current) return;
                        if (codigos.length > 0) {
                            pararCameraQr();
                            const dados = interpretarQrDemo(codigos[0].rawValue);
                            if (!dados) {
                                setQrStatus('O QR lido não é um código de treinamento reconhecido. Use um código DEVPIX de demonstração ou carregue o exemplo.');
                                return;
                            }
                            setModal(null);
                            abrirOperacao('qrcode', dados);
                            return;
                        }
                    } catch (erro) {
                        if (requisicaoAtual !== qrRequest.current) return;
                        pararCameraQr();
                        setQrStatus(`Falha ao ler o QR Code: ${erro.message}. Use o exemplo fictício.`);
                        return;
                    }
                    qrFrame.current = window.requestAnimationFrame(lerQr);
                };
                lerQr();
            } catch (erro) {
                setQrStatus(`A câmera abriu, mas o leitor QR não pôde iniciar: ${erro.message}. Use o exemplo fictício.`);
            }
        } catch (erro) {
            if (requisicaoAtual !== qrRequest.current) return;
            pararCameraQr();
            const mensagens = {
                NotAllowedError: 'Acesso à câmera negado. Permita o uso da câmera ou utilize o exemplo fictício.',
                NotFoundError: 'Nenhuma câmera foi encontrada. Você pode continuar com o exemplo fictício.',
                NotReadableError: 'A câmera está sendo usada por outro aplicativo. Feche-o ou utilize o exemplo fictício.',
                SecurityError: 'A câmera exige uma conexão segura (HTTPS ou localhost). Você pode usar o exemplo fictício.',
            };
            setQrStatus(mensagens[erro.name] || `Não foi possível abrir a câmera: ${erro.message}. Use o exemplo fictício.`);
        }
    }

    function usarExemploQr() {
        pararCameraQr();
        setModal(null);
        abrirOperacao('qrcode', { estabelecimento: 'Mercado Escola (fictício)', valor: 120.5 });
    }

    function abrirLeitorQr() {
        setQrStatus('');
        setModal('qr');
        window.setTimeout(() => iniciarCameraQr(), 0);
    }

    const transacoesFiltradas = banco.transacoes
        .map((transacao, indiceOriginal) => ({ transacao, indiceOriginal }))
        .filter(({ transacao }) => filtro !== 'agendado' || transacao.status === 'agendado')
        .reverse();

    return (
        <main className="devbank-page">
            <div className="container">
                <header className="header">
                    <div className="topbar">
                        <Link id="sair" to="/simuladores">Voltar</Link>
                        <h1>DevBank <span>ULTRA</span></h1>
                        <button className="reset-button" type="button" onClick={resetarBanco}>Limpar</button>
                    </div>
                </header>

                <section className="balance-card" aria-label="Saldo disponível">
                    <div className="balance-label">SALDO DISPONÍVEL</div>
                    <div className="balance-amount">{formatarMoeda(banco.saldo)}</div>
                    <div>
                        Limite PIX restante: {formatarMoeda(LIMITE_DIARIO - banco.gastoHoje)}
                    </div>
                </section>

                <section className="actions-grid" aria-label="Operações bancárias">
                    <button className="btn-action" type="button" onClick={() => abrirPix(false)}><span>💎</span>PIX</button>
                    <button className="btn-action" type="button" onClick={() => abrirPix(true)}><span>📅</span>Agendar</button>
                    <button className="btn-action" type="button" onClick={() => abrirOperacao('boleto')}><span>📑</span>Boletos</button>
                    <button className="btn-action" type="button" onClick={abrirLeitorQr}><span>📷</span>QR Code</button>
                    <button className="btn-action" type="button" onClick={() => abrirOperacao('deposito')}><span>💵</span>Depósito</button>
                    <button className="btn-action" type="button" onClick={() => abrirOperacao('saque')}><span>🏧</span>Saque</button>
                </section>

                <section className="history" aria-labelledby="extrato-titulo">
                    <h2 className="section-title" id="extrato-titulo">Extrato</h2>
                    <div className="filters" aria-label="Filtrar extrato">
                        <button
                            className={`filter-btn ${filtro === 'todos' ? 'active' : ''}`}
                            type="button"
                            aria-pressed={filtro === 'todos'}
                            onClick={() => setFiltro('todos')}
                        >
                            Tudo
                        </button>
                        <button
                            className={`filter-btn ${filtro === 'agendado' ? 'active' : ''}`}
                            type="button"
                            aria-pressed={filtro === 'agendado'}
                            onClick={() => setFiltro('agendado')}
                        >
                            Agendados
                        </button>
                    </div>
                    <div>
                        {transacoesFiltradas.length === 0 ? (
                            <p className="empty-state">Nenhuma movimentação encontrada.</p>
                        ) : transacoesFiltradas.map(({ transacao, indiceOriginal }) => {
                            const agendada = transacao.status === 'agendado';
                            const classeValor = agendada
                                ? 'val-wait'
                                : transacao.tipo === 'deposito' ? 'val-pos' : 'val-neg';
                            const conteudo = (
                                <>
                                    <div className="transaction-details">
                                        <div className="transaction-title">{transacao.titulo}</div>
                                        <div className="transaction-date">{transacao.data}</div>
                                        <span className={`status-badge ${agendada ? 'badge-agendado' : 'badge-pago'}`}>
                                            {transacao.status}
                                        </span>
                                        {agendada && <div className="transaction-hint">Toque para cancelar</div>}
                                    </div>
                                    <div className={`transaction-amount ${classeValor}`}>
                                        {agendada ? '' : transacao.tipo === 'deposito' ? '+' : '-'} {formatarMoeda(transacao.valor)}
                                    </div>
                                </>
                            );

                            return agendada ? (
                                <button
                                    className="transaction cancellable"
                                    type="button"
                                    key={`${indiceOriginal}-${transacao.data}`}
                                    aria-label={`${transacao.titulo}, agendado. Toque para cancelar.`}
                                    onClick={() => cancelarAgendamento(indiceOriginal)}
                                >
                                    {conteudo}
                                </button>
                            ) : (
                                <div className="transaction" key={`${indiceOriginal}-${transacao.data}`}>
                                    {conteudo}
                                </div>
                            );
                        })}
                    </div>
                </section>
            </div>

            {modal === 'pix' && (
                <dialog
                    ref={pixDialog}
                    className="pix-modal"
                    aria-labelledby="pixModalTitle"
                    onCancel={(event) => {
                        event.preventDefault();
                        setModal(null);
                    }}
                >
                    <ModalCabecalho
                        titulo={agendarPix ? 'Agendar Pix' : 'Enviar Pix'}
                        subtitulo={`Etapa ${etapaPix} de 2: ${etapaPix === 1 ? 'dados do destinatário' : 'revisão e confirmação'}`}
                        onClose={() => setModal(null)}
                    />
                    <div className="pix-modal-content">
                        <p className="pix-notice">
                            Simulação educativa: os dados abaixo são fictícios e nenhuma transferência real será feita.
                        </p>
                        <Progresso etapa={etapaPix} />
                        {etapaPix === 1 ? (
                            <form onSubmit={prepararPix}>
                                <h3>Para quem você vai transferir?</h3>
                                <div className="pix-fields">
                                    <label className="pix-field">
                                        Tipo de chave
                                        <select value={pix.tipoChave} onChange={alterarTipoChave}>
                                            {Object.keys(EXEMPLOS_CHAVE_PIX).map((tipo) => <option key={tipo}>{tipo}</option>)}
                                        </select>
                                    </label>
                                    <label className="pix-field">
                                        Chave Pix
                                        <input
                                            type={EXEMPLOS_CHAVE_PIX[pix.tipoChave].type}
                                            value={pix.chave}
                                            onChange={(event) => atualizarPix('chave', event.target.value)}
                                            required
                                            autoComplete="off"
                                        />
                                        <small>Exemplo fictício com domínio reservado para testes.</small>
                                    </label>
                                    <label className="pix-field">
                                        Nome identificado
                                        <input type="text" value="Marina Oliveira" readOnly />
                                    </label>
                                    <label className="pix-field">
                                        Instituição
                                        <input type="text" value="Banco Escola Digital (fictício)" readOnly />
                                    </label>
                                    <label className="pix-field">
                                        Valor
                                        <input
                                            type="number"
                                            min="0.01"
                                            step="0.01"
                                            value={pix.valor}
                                            onChange={(event) => atualizarPix('valor', event.target.value)}
                                            required
                                        />
                                    </label>
                                    <label className="pix-field">
                                        Descrição (opcional)
                                        <input
                                            type="text"
                                            maxLength="70"
                                            value={pix.descricao}
                                            onChange={(event) => atualizarPix('descricao', event.target.value)}
                                        />
                                    </label>
                                    {agendarPix && (
                                        <label className="pix-field">
                                            Data do agendamento
                                            <input
                                                type="date"
                                                min={dataMinima}
                                                value={pix.data}
                                                onChange={(event) => atualizarPix('data', event.target.value)}
                                                required
                                            />
                                        </label>
                                    )}
                                </div>
                                <div className="pix-actions">
                                    <button className="pix-button" type="button" onClick={() => setModal(null)}>Cancelar</button>
                                    <button className="pix-button pix-button-primary" type="submit">Continuar</button>
                                </div>
                            </form>
                        ) : (
                            <section aria-labelledby="pixReviewTitle">
                                <h3 id="pixReviewTitle">Confira os dados antes de confirmar</h3>
                                <dl className="pix-summary">
                                    <div><dt>Destinatário</dt><dd>Marina Oliveira</dd></div>
                                    <div><dt>Instituição</dt><dd>Banco Escola Digital (fictício)</dd></div>
                                    <div><dt>Chave Pix</dt><dd>{pix.tipoChave}: {pix.chave}</dd></div>
                                    <div><dt>Descrição</dt><dd>{pix.descricao.trim() || 'Sem descrição'}</dd></div>
                                    {agendarPix && (
                                        <div><dt>Data do agendamento</dt><dd>{pix.data.split('-').reverse().join('/')}</dd></div>
                                    )}
                                    <div>
                                        <dt>Valor</dt>
                                        <dd className="pix-summary-amount">{formatarMoeda(Number(pix.valor))}</dd>
                                    </div>
                                </dl>
                                <div className="pix-actions">
                                    <button className="pix-button" type="button" onClick={voltarPix}>Voltar</button>
                                    <button className="pix-button pix-button-primary" type="button" onClick={confirmarPix}>
                                        {agendarPix ? 'Confirmar agendamento' : 'Confirmar Pix'}
                                    </button>
                                </div>
                            </section>
                        )}
                    </div>
                </dialog>
            )}

            {modal === 'operation' && operacao && (
                <dialog
                    ref={operacaoDialog}
                    className="pix-modal"
                    aria-labelledby="operationTitle"
                    onCancel={(event) => {
                        event.preventDefault();
                        setModal(null);
                        setOperacao(null);
                    }}
                >
                    <ModalCabecalho
                        titulo={{
                            boleto: 'Pagar boleto',
                            deposito: 'Fazer depósito',
                            saque: 'Fazer saque',
                            qrcode: 'Pagar com QR Code',
                        }[operacao.tipo]}
                        subtitulo={`Etapa ${operacao.etapa} de 2: ${operacao.etapa === 1 ? 'informe os dados' : 'revisão e confirmação'}`}
                        onClose={() => {
                            setModal(null);
                            setOperacao(null);
                        }}
                    />
                    <div className="pix-modal-content">
                        <p className="pix-notice">
                            Ambiente de aprendizado. Os dados e operações são fictícios e não afetam uma conta real.
                        </p>
                        <Progresso etapa={operacao.etapa} />
                        {operacao.etapa === 1 ? (
                            <form onSubmit={prepararOperacao}>
                                <div className="pix-fields">
                                    {operacao.tipo === 'boleto' && (
                                        <>
                                            <label className="pix-field">
                                                Código de barras
                                                <input
                                                    type="text"
                                                    inputMode="numeric"
                                                    minLength="47"
                                                    maxLength="48"
                                                    value={operacao.campos.codigo}
                                                    onChange={(event) => atualizarCampoOperacao('codigo', event.target.value)}
                                                    autoComplete="off"
                                                    required
                                                />
                                                <small>Use o código fictício preenchido ou digite de 47 a 48 números.</small>
                                            </label>
                                            <label className="pix-field">
                                                Beneficiário
                                                <input type="text" value={operacao.campos.beneficiario} readOnly />
                                            </label>
                                            <label className="pix-field">
                                                Valor do boleto
                                                <input
                                                    type="number"
                                                    min="0.01"
                                                    step="0.01"
                                                    value={operacao.campos.valor}
                                                    onChange={(event) => atualizarCampoOperacao('valor', event.target.value)}
                                                    required
                                                />
                                            </label>
                                        </>
                                    )}
                                    {operacao.tipo === 'deposito' && (
                                        <>
                                            <label className="pix-field">
                                                Local do depósito
                                                <select
                                                    value={operacao.campos.local}
                                                    onChange={(event) => atualizarCampoOperacao('local', event.target.value)}
                                                >
                                                    <option>Caixa eletrônico de treinamento</option>
                                                    <option>Agência Escola (fictícia)</option>
                                                </select>
                                            </label>
                                            <label className="pix-field">
                                                Valor do depósito
                                                <input
                                                    type="number"
                                                    min="0.01"
                                                    step="0.01"
                                                    value={operacao.campos.valor}
                                                    onChange={(event) => atualizarCampoOperacao('valor', event.target.value)}
                                                    required
                                                />
                                            </label>
                                            <label className="pix-field">
                                                Observação (opcional)
                                                <input
                                                    type="text"
                                                    value={operacao.campos.descricao}
                                                    onChange={(event) => atualizarCampoOperacao('descricao', event.target.value)}
                                                />
                                            </label>
                                        </>
                                    )}
                                    {operacao.tipo === 'saque' && (
                                        <>
                                            <label className="pix-field">
                                                Conta
                                                <input type="text" value={operacao.campos.conta} readOnly />
                                            </label>
                                            <label className="pix-field">
                                                Local do saque
                                                <select
                                                    value={operacao.campos.local}
                                                    onChange={(event) => atualizarCampoOperacao('local', event.target.value)}
                                                >
                                                    <option>Caixa eletrônico de treinamento</option>
                                                    <option>Agência Escola (fictícia)</option>
                                                </select>
                                            </label>
                                            <label className="pix-field">
                                                Valor do saque
                                                <input
                                                    type="number"
                                                    min="0.01"
                                                    step="0.01"
                                                    value={operacao.campos.valor}
                                                    onChange={(event) => atualizarCampoOperacao('valor', event.target.value)}
                                                    required
                                                />
                                            </label>
                                        </>
                                    )}
                                    {operacao.tipo === 'qrcode' && (
                                        <>
                                            <label className="pix-field">
                                                Estabelecimento
                                                <input type="text" value={operacao.campos.estabelecimento} readOnly />
                                            </label>
                                            <label className="pix-field">
                                                Valor identificado no QR
                                                <input
                                                    type="number"
                                                    min="0.01"
                                                    step="0.01"
                                                    value={operacao.campos.valor}
                                                    readOnly
                                                    required
                                                />
                                                <small>O código precisa estar no formato de demonstração informado na tela da câmera.</small>
                                            </label>
                                        </>
                                    )}
                                </div>
                                <div className="pix-actions">
                                    <button
                                        className="pix-button"
                                        type="button"
                                        onClick={() => {
                                            setModal(null);
                                            setOperacao(null);
                                        }}
                                    >
                                        Cancelar
                                    </button>
                                    <button className="pix-button pix-button-primary" type="submit">Continuar</button>
                                </div>
                            </form>
                        ) : (
                            <section aria-labelledby="operationReviewTitle">
                                <h3 id="operationReviewTitle">Confira os dados antes de confirmar</h3>
                                <dl className="pix-summary">
                                    {operacao.detalhes.map(([rotulo, valor]) => (
                                        <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>
                                    ))}
                                </dl>
                                <div className="pix-actions">
                                    <button className="pix-button" type="button" onClick={voltarOperacao}>Voltar</button>
                                    <button className="pix-button pix-button-primary" type="button" onClick={confirmarOperacao}>
                                        Confirmar
                                    </button>
                                </div>
                            </section>
                        )}
                    </div>
                </dialog>
            )}

            {modal === 'qr' && (
                <dialog
                    ref={qrDialog}
                    className="pix-modal"
                    aria-labelledby="qrModalTitle"
                    onCancel={(event) => {
                        event.preventDefault();
                        fecharLeitorQr();
                    }}
                >
                    <ModalCabecalho titulo="Ler QR Code" subtitulo="Leitura de um código de demonstração" onClose={fecharLeitorQr} rotuloFechar="Fechar câmera" />
                    <div className="pix-modal-content">
                        <p className="pix-notice">
                            Use um QR de treino no formato <strong>DEVPIX|Estabelecimento|valor</strong>, por exemplo{' '}
                            <code>DEVPIX|Mercado Escola|120.50</code>. Nenhum pagamento real será feito.
                        </p>
                        <video
                            ref={videoQr}
                            className="qr-video"
                            autoPlay
                            muted
                            playsInline
                            aria-label="Prévia da câmera para leitura do QR Code"
                        />
                        <p className="qr-status" role="status" aria-live="polite">{qrStatus}</p>
                        <div className="pix-actions">
                            <button className="pix-button" type="button" onClick={iniciarCameraQr}>Tentar câmera</button>
                            <button className="pix-button pix-button-primary" type="button" onClick={usarExemploQr}>
                                Usar exemplo fictício
                            </button>
                        </div>
                    </div>
                </dialog>
            )}

            {carregando && (
                <div className="loader" role="status" aria-live="polite">
                    <div className="spinner" />
                    <p>{mensagemCarregamento}</p>
                </div>
            )}
        </main>
    );
}

export default SimuladorBanco;
