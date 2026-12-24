<script lang="ts">
	import LegalShell from '#lib/components/LegalShell.svelte';
</script>

<svelte:head>
	<title>Termos de Uso | TrackRide</title>
	<meta name="description" content="Termos de uso do aplicativo TrackRide." />
</svelte:head>

<LegalShell
	title="Termos de Uso"
	description="Ao criar uma conta ou utilizar o TrackRide, você concorda com estes termos. Última atualização: 16 de agosto de 2026."
>
	<section>
		<h2>1. Finalidade do serviço</h2>
		<p>
			O TrackRide ajuda motociclistas a planejar rotas, consultar condições meteorológicas,
			organizar paradas e registrar percursos. O serviço está em desenvolvimento contínuo e pode
			mudar, ganhar ou perder recursos.
		</p>
	</section>

	<section>
		<h2>2. Conta e uso adequado</h2>
		<p>
			Você deve fornecer informações verdadeiras, proteger sua senha e usar o app de forma lícita.
			Não é permitido tentar invadir, sobrecarregar, automatizar abusivamente ou prejudicar o
			TrackRide e seus serviços parceiros.
		</p>
	</section>

	<section>
		<h2>3. Segurança na pilotagem</h2>
		<p>
			Rotas, clima, alertas, postos e tempos são estimativas obtidas de fontes externas e podem
			conter erros, atrasos ou indisponibilidades. Confirme sinalização, condições reais da via,
			autonomia e previsão oficial antes de sair.
		</p>
		<p class="legal-note">
			Não interaja com o celular enquanto pilota. Pare em local seguro antes de alterar uma rota ou
			consultar detalhes. Você continua responsável pelas decisões de condução.
		</p>
	</section>

	<section>
		<h2>4. Conteúdo e serviços de terceiros</h2>
		<p>
			Dados dos postos e pedágios © <a href="https://www.openstreetmap.org/copyright">
				colaboradores do OpenStreetMap
			</a>, distribuídos sob a <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>. A
			base do aplicativo usa extratos da
			<a href="https://download.geofabrik.de/south-america/brazil.html">Geofabrik</a>.
		</p>
		<p>
			Mapas, rotas, geocodificação e clima dependem de provedores externos sujeitos a termos e
			disponibilidade próprios. Ao tornar uma rota pública, você permite que ela seja exibida a
			outros usuários nos recursos comunitários do app.
		</p>
	</section>

	<section>
		<h2>5. Disponibilidade e responsabilidade</h2>
		<p>
			Buscamos manter o serviço funcional, mas não garantimos operação ininterrupta, precisão
			absoluta ou adequação a toda viagem. Na extensão permitida pela lei, o TrackRide não se
			responsabiliza por decisões tomadas exclusivamente com base em estimativas do app.
		</p>
	</section>

	<section>
		<h2>6. Encerramento e alterações</h2>
		<p>
			Você pode encerrar sua conta a qualquer momento em <a href="/excluir-conta">Excluir conta</a>.
			Podemos restringir uso abusivo ou ilegal. Alterações relevantes destes termos serão publicadas
			nesta página com a nova data de atualização.
		</p>
		<p>
			Em caso de dúvida, escreva para <a href="mailto:trackride.app@gmail.com">
				trackride.app@gmail.com
			</a>
			ou acesse o GitHub do desenvolvedor
			<a href="https://github.com/br1ansouza" target="_blank" rel="noreferrer">@br1ansouza</a>.
		</p>
	</section>
</LegalShell>
