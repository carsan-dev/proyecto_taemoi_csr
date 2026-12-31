package com.taemoi.project.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.concurrent.CopyOnWriteArrayList;

import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.mail.MailSenderAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.env.PropertiesPropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.PropertiesLoaderUtils;
import org.springframework.mail.javamail.JavaMailSenderImpl;

/**
 * El correo solo sale cifrado y hacia un servidor con certificado válido: sin {@code ssl.trust} (que acepta cualquier
 * firmante) y con STARTTLS obligatorio (sin él, la contraseña viajaría en claro si el servidor no lo ofrece).
 */
class CorreoCifradoObligatorioTest {

	private static final String PREFIJO = "spring.mail.properties.";

	@ParameterizedTest
	@ValueSource(strings = { "application.properties", "application-production.properties" })
	void laConfiguracionValidaElCertificadoYExigeStarttls(String fichero) throws IOException {
		Properties propiedades = cargar(fichero);

		assertThat(propiedades.stringPropertyNames()).as("%s: ssl.trust anula la validación del certificado", fichero)
				.noneMatch(clave -> clave.toLowerCase(Locale.ROOT).endsWith(".ssl.trust"));
		assertThat(propiedades.stringPropertyNames().stream()
				.filter(clave -> clave.toLowerCase(Locale.ROOT).endsWith(".ssl.checkserveridentity"))
				.map(propiedades::getProperty)).as("%s: comprobación del nombre del servidor", fichero)
				.allMatch(valor -> "true".equalsIgnoreCase(valor.trim()));
		assertThat(propiedades.getProperty(PREFIJO + "mail.smtp.starttls.enable")).isEqualTo("true");
		assertThat(propiedades.getProperty(PREFIJO + "mail.smtp.starttls.required")).isEqualTo("true");
	}

	@ParameterizedTest
	@ValueSource(strings = { "application.properties", "application-production.properties" })
	@Timeout(30)
	void sinStarttlsElClienteSeVaAntesDeIdentificarse(String fichero) throws Exception {
		Properties propiedades = cargar(fichero);

		try (ServidorSmtpSinCifrado servidor = new ServidorSmtpSinCifrado()) {
			new ApplicationContextRunner()
					.withConfiguration(AutoConfigurations.of(MailSenderAutoConfiguration.class))
					.withInitializer(contexto -> contexto.getEnvironment().getPropertySources()
							.addLast(new PropertiesPropertySource(fichero, propiedades)))
					.withPropertyValues("spring.mail.host=127.0.0.1", "spring.mail.port=" + servidor.puerto(),
							"spring.mail.username=falso@example.test", "spring.mail.password=clave-falsa")
					.run(contexto -> {
						JavaMailSenderImpl correo = contexto.getBean(JavaMailSenderImpl.class);
						assertThatThrownBy(correo::testConnection).hasMessageContaining("STARTTLS");
					});

			servidor.esperarFin();
			assertThat(servidor.recibido()).as("solo el saludo y la despedida, nunca AUTH ni la contraseña").isNotEmpty()
					.allMatch(linea -> linea.startsWith("EHLO ") || linea.equals("QUIT"));
		}
	}

	private static Properties cargar(String fichero) throws IOException {
		return PropertiesLoaderUtils.loadProperties(new ClassPathResource(fichero));
	}

	/** Atiende una conexión, ofrece AUTH pero no STARTTLS, y apunta todo lo que manda el cliente. */
	private static final class ServidorSmtpSinCifrado implements AutoCloseable {

		private final ServerSocket escucha = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
		private final List<String> recibido = new CopyOnWriteArrayList<>();
		private final Thread hilo = Thread.ofPlatform().daemon().start(this::atender);

		private ServidorSmtpSinCifrado() throws IOException {
		}

		private int puerto() {
			return escucha.getLocalPort();
		}

		private List<String> recibido() {
			return recibido;
		}

		private void esperarFin() throws InterruptedException {
			hilo.join(10_000);
			assertThat(hilo.isAlive()).as("el servidor falso sigue esperando al cliente").isFalse();
		}

		private void atender() {
			try (Socket cliente = escucha.accept();
					BufferedReader entrada = new BufferedReader(
							new InputStreamReader(cliente.getInputStream(), StandardCharsets.US_ASCII));
					OutputStream salida = cliente.getOutputStream()) {
				cliente.setSoTimeout(5_000);
				responder(salida, "220 servidor falso");
				String linea;
				while ((linea = entrada.readLine()) != null) {
					recibido.add(linea);
					if (linea.startsWith("EHLO")) {
						responder(salida, "250-servidor falso\r\n250 AUTH PLAIN");
					} else if (linea.startsWith("AUTH")) {
						responder(salida, "235 aceptado");
					} else if (linea.startsWith("QUIT")) {
						responder(salida, "221 fin");
						return;
					} else {
						responder(salida, "250 vale");
					}
				}
			} catch (IOException e) {
				// El cliente cortó o el test cerró la escucha: lo recibido hasta aquí es lo que se comprueba.
			}
		}

		private static void responder(OutputStream salida, String respuesta) throws IOException {
			salida.write((respuesta + "\r\n").getBytes(StandardCharsets.US_ASCII));
			salida.flush();
		}

		@Override
		public void close() throws IOException {
			escucha.close();
		}
	}
}
