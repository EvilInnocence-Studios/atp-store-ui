import { services } from "@core/lib/api";
import { getSystemContext, serializeError } from "@core/lib/errorUtils";
import { flash } from "@core/lib/flash";
import { overridable } from "@core/lib/overridable";
import { useLoaderAsync } from "@core/lib/useLoader";
import { IOrder } from "@store-shared/order/types";
import { IProduct } from "@store-shared/product/types";
import { useCart } from "@store/lib/useCart";
import { useLoggedInUser } from "@uac/lib/login/services";
import { useLoginForm } from "@uac/lib/useLoginForm";
import { useNavigate } from "react-router";
import { prop } from "ts-functional";
import { createInjector, inject, mergeProps } from "unstateless";
import { CartComponent } from "./Cart.component";
import { CartProps, ICartInputProps, ICartProps } from "./Cart.d";

const getCartContext = (cart: any) => {
    return {
        items: cart.products.map((p: IProduct) => ({
            id: p.id,
            name: p.name,
            price: p.price,
        })),
        totals: cart.totals,
        couponCode: cart.couponCode,
    };
};

const injectCartProps = createInjector(({}:ICartInputProps):ICartProps => {
    const [{user}] = useLoggedInUser();
    const cart = useCart();
    const navigate = useNavigate();
    const loader = useLoaderAsync();
    const loginModal = useLoginForm();

    const ids = cart.products.map(prop("id"));

    const reportOrderError = (stage: string, data: any) => {
        console.error(`Order Error (${stage})`, data);
        services().errorReport(`Order Error (${stage})`, {
            stage,
            error: serializeError(data),
            context: {
                userId: user.id,
                cart: getCartContext(cart),
                system: getSystemContext(),
            }
        }).catch((reportErr: any) => {
            console.error("Failed to send errorReport:", reportErr);
        });
    };

    const createOrder = (_data:any, _actions:any) => {
        return services().order.start(
            user.id, {
                ids,
                couponCode: cart.couponCode,
            }).then((order:any) => {
                return order.transactionId;
            });
    }

    const finishOrder = (order:IOrder) => {
        flash.success("Order placed successfully")();
        cart.clear();
        navigate(`/my-account/orders/${order.id}`);
    }

    const onApprove = (_data:any, actions:any) => 
        actions.order.capture().then((details:any) => 
            loader(() => services().order.finalize(user.id, details.id)
                .then(finishOrder)
                .catch((error: any) => {
                    reportOrderError("finalize", error);
                    flash.error("There was a problem finalizing your order. Please contact support.")();
                })
            )
        ).catch((error: any) => {
            reportOrderError("capture", error);
            flash.error("There was a problem capturing your PayPal payment. Please contact support.")();
        });

    const onCancel = (data:any) => {
        services().errorReport("Order Cancelled", {
            error: serializeError(data),
            context: {
                userId: user.id,
                cart: getCartContext(cart),
                system: getSystemContext(),
            }
        }).catch((reportErr: any) => {
            console.error("Failed to send errorReport:", reportErr);
        });
    }

    const onError = (data:any) => {
        flash.error("An error occurred while processing your order. Please try again or contact support.")();
        reportOrderError("paypal", data);
    }

    const completeFreeOrder = () => {
        loader(() => services().order.finalizeFreeOrder(user.id, ids)
            .then(finishOrder)
            .catch((error: any) => {
                reportOrderError("completeFreeOrder", error);
                flash.error("There was a problem completing your order. Please contact support.")();
            })
        );
    }

    return {
        ...cart,
        isLoading: cart.isLoading || loader.isLoading,
        userId: user.id,
        createOrder,
        onApprove,
        onCancel,
        onError,
        completeFreeOrder,
        loginModal,
    };
});

const connect = inject<ICartInputProps, CartProps>(mergeProps(
    injectCartProps,
));
export const connectCart = connect;

export const Cart = overridable<ICartInputProps>(connect(CartComponent));
