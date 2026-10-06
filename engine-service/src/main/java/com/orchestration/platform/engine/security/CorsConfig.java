package com.orchestration.platform.engine.security;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

/**
 * Browsers of applications served from another origin (an end-user application on its own host) may call
 * the engine directly when their origin is listed under {@code platform.cors.allowed-origins}. In
 * development the applications proxy the engine through their dev server instead, so nothing is listed.
 */
@Configuration
@EnableConfigurationProperties(CorsConfig.Properties.class)
public class CorsConfig {

    @ConfigurationProperties(prefix = "platform.cors")
    public record Properties(List<String> allowedOrigins) {
        public Properties {
            allowedOrigins = allowedOrigins == null ? List.of() : allowedOrigins;
        }
    }

    @Bean
    public FilterRegistrationBean<CorsFilter> corsFilter(Properties properties) {
        CorsConfiguration config = new CorsConfiguration();
        if (!properties.allowedOrigins().isEmpty()) {
            config.setAllowedOriginPatterns(properties.allowedOrigins());
            config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
            config.setAllowedHeaders(List.of("*"));
            config.setExposedHeaders(List.of("Content-Disposition"));
            config.setAllowCredentials(true);
            config.setMaxAge(3600L);
        }
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        if (!properties.allowedOrigins().isEmpty()) {
            source.registerCorsConfiguration("/**", config);
        }
        FilterRegistrationBean<CorsFilter> bean = new FilterRegistrationBean<>(new CorsFilter(source));
        bean.setOrder(Ordered.HIGHEST_PRECEDENCE);
        return bean;
    }
}
