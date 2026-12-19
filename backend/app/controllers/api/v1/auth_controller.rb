module Api
  module V1
    class AuthController < BaseController
      skip_before_action :authenticate!, only: [ :register, :login, :forgot_password, :reset_password ]
      wrap_parameters false

      rate_limit to: 10, within: 1.minute, only: [ :login, :register ],
        with: -> { render json: { error: "Muitas tentativas. Aguarde um minuto." }, status: :too_many_requests }
      rate_limit to: 10, within: 5.minutes, only: :login, by: -> { "login-email:#{params[:email].to_s.strip.downcase}" },
        with: -> { render json: { error: "Muitas tentativas. Aguarde alguns minutos." }, status: :too_many_requests }
      rate_limit to: 5, within: 15.minutes, only: [ :forgot_password, :reset_password ],
        with: -> { render json: { error: "Muitas tentativas. Aguarde alguns minutos." }, status: :too_many_requests }
      rate_limit to: 5, within: 1.hour, only: :destroy_account,
        with: -> { render json: { error: "Muitas tentativas. Aguarde antes de tentar novamente." }, status: :too_many_requests }

      def register
        user = User.new(register_params)

        if User.reserved_email?(user.email)
          return render json: { errors: [ "Email não permitido" ] }, status: :unprocessable_entity
        end

        if user.save
          token = JwtService.encode(user.id)
          render json: { token: token, user: user_response(user) }, status: :created
        else
          render json: { errors: user.errors.full_messages }, status: :unprocessable_entity
        end
      end

      def login
        user = User.authenticate_with(email: params[:email], password: params[:password])

        if user
          token = JwtService.encode(user.id)
          render json: { token: token, user: user_response(user) }
        else
          render json: { error: "Email ou senha inválidos" }, status: :unauthorized
        end
      end

      def me
        render json: { user: user_response(current_user) }
      end

      def update_profile
        if current_user.update(profile_params)
          render json: { user: user_response(current_user) }
        else
          render json: { errors: current_user.errors.full_messages }, status: :unprocessable_entity
        end
      end

      def destroy_account
        unless current_user.authenticate(params[:password])
          return render json: { error: "Senha incorreta" }, status: :unprocessable_entity
        end

        current_user.destroy!
        head :no_content
      end

      def forgot_password
        user = User.find_by_normalized_email(params[:email])

        if user && !user.community_account?
          raw_token = user.generate_reset_token!

          if ActionMailer::Base.perform_deliveries
            begin
              UserMailer.reset_password(user, raw_token).deliver_now
            rescue StandardError => e
              Rails.logger.error("[forgot_password] falha no envio: #{e.class}")
            end
          else
            Rails.logger.warn("[forgot_password] envio desligado: nenhum provedor configurado")
          end
        end

        render json: { message: "Se o email existir, enviaremos instruções de recuperação." }
      end

      def reset_password
        user = User.find_by_reset_token(params[:token])

        if user.nil? || !user.reset_token_valid?
          return render json: { error: "Token inválido ou expirado" }, status: :unprocessable_entity
        end

        if user.update(password: params[:password], password_confirmation: params[:password_confirmation])
          user.clear_reset_token!
          notify_password_changed(user)
          render json: { message: "Senha redefinida com sucesso" }
        else
          render json: { errors: user.errors.full_messages }, status: :unprocessable_entity
        end
      end

      private

      def notify_password_changed(user)
        return unless ActionMailer::Base.perform_deliveries

        UserMailer.password_changed(user).deliver_now
      rescue StandardError => e
        Rails.logger.error("[reset_password] falha no aviso de troca: #{e.class}")
      end

      def register_params
        params.permit(:name, :email, :password, :password_confirmation)
      end

      def profile_params
        params.permit(:name, :riding_preference, :fuel_range_km)
      end

      def user_response(user)
        {
          id: user.id,
          name: user.name,
          email: user.email,
          riding_preference: user.riding_preference,
          fuel_range_km: user.fuel_range_km,
          created_at: user.created_at
        }
      end
    end
  end
end
